"""Video upload and analysis routes — SSE streaming for real-time frames."""
import os
import uuid
import asyncio
import json
from datetime import datetime
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import aiofiles

import services.video_service as _vsvc
from services.video_service import get_processor, stop_processor
from database import db as database

router = APIRouter()
UPLOADS_DIR = Path("uploads")
UPLOADS_DIR.mkdir(exist_ok=True)

# In-memory status store per session
_session_status: dict = {}


@router.post("/videos/upload")
async def upload_video(file: UploadFile = File(...)):
    """Accept MP4 / AVI uploads and save to disk."""
    allowed = {".mp4", ".avi", ".mov", ".mkv"}
    ext = Path(file.filename).suffix.lower()
    if ext not in allowed:
        raise HTTPException(400, f"Unsupported file type: {ext}. Use {allowed}")

    session_id = str(uuid.uuid4())
    save_path = UPLOADS_DIR / f"{session_id}{ext}"

    async with aiofiles.open(save_path, "wb") as f:
        while chunk := await file.read(1024 * 1024):  # 1 MB chunks
            await f.write(chunk)

    # Register session
    session_doc = {
        "_id": session_id,
        "filename": file.filename,
        "path": str(save_path),
        "status": "uploaded",
        "start_time": datetime.utcnow().isoformat(),
        "end_time": None,
        "total_frames": 0,
        "avg_vehicles": 0,
    }
    await database.insert_one("video_sessions", session_doc)
    _session_status[session_id] = {"status": "uploaded", "last_result": None}

    return {
        "session_id": session_id,
        "filename": file.filename,
        "path": str(save_path),
        "status": "uploaded",
    }


@router.post("/videos/analyze/{session_id}")
async def start_analysis(session_id: str, background_tasks: BackgroundTasks):
    """Start AI analysis in background; client polls /status or uses /stream."""
    sessions = await database.find_many("video_sessions", {"_id": session_id})
    if not sessions:
        raise HTTPException(404, "Session not found")
    session = sessions[0]
    if session.get("status") == "processing":
        return {"message": "Already processing", "session_id": session_id}

    await database.update_one("video_sessions", session_id, {"status": "processing"})
    _session_status[session_id] = {"status": "processing", "last_result": None}

    background_tasks.add_task(_run_analysis, session_id, session["path"])
    return {"message": "Analysis started", "session_id": session_id}


@router.get("/videos/stream/{session_id}")
async def stream_frames(session_id: str):
    """Server-Sent Events stream — continuously yields every new frame as it arrives."""
    async def event_gen():
        last_frame_idx = -1
        # Wait up to 30s for processing to start
        for _ in range(300):
            if _session_status.get(session_id, {}).get("status") in ("processing", "completed", "error"):
                break
            await asyncio.sleep(0.1)

        while True:
            status = _session_status.get(session_id, {})
            result = status.get("last_result")

            if result and result.get("frame_idx", -1) != last_frame_idx:
                last_frame_idx = result["frame_idx"]
                yield f"data: {json.dumps(result)}\n\n"

            if status.get("status") in ("completed", "stopped"):
                yield f"data: {json.dumps({'done': True, 'status': status['status']})}\n\n"
                break
            if status.get("status") == "error":
                yield f"data: {json.dumps({'done': True, 'status': 'error', 'error': status.get('error', '')})}\n\n"
                break

            await asyncio.sleep(0.05)  # poll every 50 ms → up to 20 fps push rate

    return StreamingResponse(event_gen(), media_type="text/event-stream",
                              headers={"Cache-Control": "no-cache",
                                       "X-Accel-Buffering": "no",
                                       "Connection": "keep-alive"})


@router.get("/videos/status/{session_id}")
async def get_status(session_id: str):
    """Polling fallback — returns latest processing result."""
    return _session_status.get(session_id, {"status": "unknown"})


@router.post("/videos/stop/{session_id}")
async def stop_analysis(session_id: str):
    stop_processor(session_id)
    _session_status[session_id] = {"status": "stopped", "last_result": None}
    await database.update_one("video_sessions", session_id, {"status": "stopped"})
    return {"message": "Analysis stopped", "session_id": session_id}


@router.post("/videos/reset/{session_id}")
async def reset_analysis(session_id: str):
    stop_processor(session_id)
    _session_status.pop(session_id, None)
    return {"message": "Reset complete"}


@router.get("/videos/sessions")
async def list_sessions():
    sessions = await database.find_many("video_sessions", limit=20)
    return sessions


class StreamSourceRequest(BaseModel):
    source: str  # RTSP URL, webcam index "0", or file path
    label: str = "Live Stream"


@router.post("/videos/stream-source")
async def start_stream_source(body: StreamSourceRequest, background_tasks: BackgroundTasks):
    """
    Start analysis on ANY OpenCV-compatible source:
      - Webcam:      source = "0"  (or "1", "2" …)
      - RTSP/IP cam: source = "rtsp://user:pass@192.168.1.100:554/stream"
      - HTTP stream: source = "http://192.168.1.100:8080/video"
      - File path:   source = "/abs/path/to/video.mp4"
    """
    # Resolve webcam index
    source: any = body.source
    if source.isdigit():
        source = int(source)

    session_id = str(uuid.uuid4())
    session_doc = {
        "_id": session_id,
        "filename": body.label,
        "path": str(body.source),
        "status": "processing",
        "start_time": datetime.utcnow().isoformat(),
        "end_time": None,
        "total_frames": 0,
        "avg_vehicles": 0,
    }
    await database.insert_one("video_sessions", session_doc)
    _session_status[session_id] = {"status": "processing", "last_result": None}

    background_tasks.add_task(_run_analysis, session_id, source)
    return {"message": "Stream analysis started", "session_id": session_id, "source": body.source}



# ── Runtime speed settings ────────────────────────────────────────────────────

class SpeedSettingsRequest(BaseModel):
    process_every_n: int = 6
    jpeg_quality: int = 50
    preview_max_dim: int = 960
    stats_write_every: int = 5


@router.get("/settings/processing")
async def get_processing_settings():
    """Return current runtime processing speed settings."""
    return {
        "process_every_n": _vsvc.PROCESS_EVERY_N,
        "jpeg_quality": _vsvc.JPEG_QUALITY,
        "preview_max_dim": _vsvc.PREVIEW_MAX_DIM,
        "stats_write_every": _vsvc.STATS_WRITE_EVERY,
    }


@router.post("/settings/processing")
async def update_processing_settings(body: SpeedSettingsRequest):
    """
    Hot-update processing speed settings at runtime — no restart needed.
    Changes apply to the next frame processed by any active session.
    """
    if not (1 <= body.process_every_n <= 30):
        raise HTTPException(400, "process_every_n must be 1–30")
    if not (10 <= body.jpeg_quality <= 95):
        raise HTTPException(400, "jpeg_quality must be 10–95")
    if not (320 <= body.preview_max_dim <= 3840):
        raise HTTPException(400, "preview_max_dim must be 320–3840")
    if not (1 <= body.stats_write_every <= 60):
        raise HTTPException(400, "stats_write_every must be 1–60")

    _vsvc.PROCESS_EVERY_N   = body.process_every_n
    _vsvc.JPEG_QUALITY       = body.jpeg_quality
    _vsvc.PREVIEW_MAX_DIM    = body.preview_max_dim
    _vsvc.STATS_WRITE_EVERY  = body.stats_write_every

    return {"message": "Settings updated", **body.model_dump()}


# ── Background task ───────────────────────────────────────────────────────────
async def _run_analysis(session_id: str, video_path: str):
    processor = get_processor(session_id)
    try:
        async for result in processor.process_video(video_path, session_id):
            _session_status[session_id] = {
                "status": "processing",
                "last_result": result,
            }
        _session_status[session_id]["status"] = "completed"
    except Exception as exc:
        _session_status[session_id] = {"status": "error", "error": str(exc)}
