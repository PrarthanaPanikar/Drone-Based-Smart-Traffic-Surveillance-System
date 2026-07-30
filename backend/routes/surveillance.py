"""
Surveillance routes — new architecture.

POST /api/surveillance/upload          — upload video
POST /api/surveillance/{id}/start      — start AI worker
POST /api/surveillance/{id}/pause
POST /api/surveillance/{id}/resume
POST /api/surveillance/{id}/stop
GET  /api/surveillance/active          — get active session state
GET  /api/surveillance/{id}            — get session state
POST /api/surveillance/{id}/calibrate  — set pixels_per_metre
POST /api/surveillance/stream-source   — start webcam / RTSP
WS   /ws/surveillance/{id}             — live WebSocket feed
"""
import asyncio
import json
import uuid
from datetime import datetime
from pathlib import Path

import aiofiles
from fastapi import APIRouter, UploadFile, File, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

from database import db as database
from services.surveillance_session import (
    create_session,
    get_active_session,
    clear_active_session,
    SurveillanceSession,
)

router = APIRouter()
UPLOADS_DIR = Path("uploads")
UPLOADS_DIR.mkdir(exist_ok=True)


# ─────────────────────────────────────────────────────────────────────────────
# Upload
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/surveillance/upload")
async def upload_video(file: UploadFile = File(...)):
    """Upload an MP4/AVI/MOV/MKV and create a surveillance session."""
    allowed = {".mp4", ".avi", ".mov", ".mkv"}
    ext = Path(file.filename).suffix.lower()
    if ext not in allowed:
        raise HTTPException(400, f"Unsupported type: {ext}")

    session_id = str(uuid.uuid4())
    save_path  = UPLOADS_DIR / f"{session_id}{ext}"

    async with aiofiles.open(save_path, "wb") as f:
        while chunk := await file.read(1024 * 1024):
            await f.write(chunk)

    # Stop any previous session
    prev = get_active_session()
    if prev:
        prev.stop()

    session = create_session(session_id, str(save_path), file.filename)

    doc = {
        "_id":        session_id,
        "filename":   file.filename,
        "path":       str(save_path),
        "status":     "uploaded",
        "start_time": datetime.utcnow().isoformat(),
        "end_time":   None,
        "total_frames": 0,
        "avg_vehicles": 0,
    }
    await database.insert_one("video_sessions", doc)

    return {
        "session_id": session_id,
        "filename":   file.filename,
        "status":     "uploaded",
    }


# ─────────────────────────────────────────────────────────────────────────────
# Stream-source (webcam / RTSP)
# ─────────────────────────────────────────────────────────────────────────────

class StreamSourceRequest(BaseModel):
    source: str
    label: str = "Live Stream"
    location: dict = {}


@router.post("/surveillance/stream-source")
async def start_stream_source(body: StreamSourceRequest):
    session_id = str(uuid.uuid4())
    prev = get_active_session()
    if prev:
        prev.stop()

    session = create_session(session_id, body.source, body.label)
    session.location = body.location

    doc = {
        "_id":        session_id,
        "filename":   body.label,
        "path":       body.source,
        "status":     "processing",
        "start_time": datetime.utcnow().isoformat(),
        "end_time":   None,
        "total_frames": 0,
        "avg_vehicles": 0,
    }
    await database.insert_one("video_sessions", doc)
    await session.start()

    return {"session_id": session_id, "status": "processing"}


# ─────────────────────────────────────────────────────────────────────────────
# Control endpoints
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/surveillance/{session_id}/start")
async def start_session(session_id: str):
    session = _get_or_raise(session_id)
    await session.start()
    await database.update_one("video_sessions", session_id, {"status": "processing"})
    return {"status": "processing", "session_id": session_id}


@router.post("/surveillance/{session_id}/pause")
async def pause_session(session_id: str):
    session = _get_or_raise(session_id)
    session.pause()
    return {"status": "paused"}


@router.post("/surveillance/{session_id}/resume")
async def resume_session(session_id: str):
    session = _get_or_raise(session_id)
    session.resume()
    return {"status": "processing"}


@router.post("/surveillance/{session_id}/stop")
async def stop_session(session_id: str):
    session = _get_or_raise(session_id)
    session.stop()
    await database.update_one("video_sessions", session_id, {"status": "stopped"})
    return {"status": "stopped"}


@router.post("/surveillance/stop-active")
async def stop_active():
    s = get_active_session()
    if s:
        s.stop()
        return {"status": "stopped", "session_id": s.session_id}
    return {"status": "no_active_session"}


# ─────────────────────────────────────────────────────────────────────────────
# Read endpoints
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/surveillance/active")
async def get_active():
    s = get_active_session()
    if not s:
        return {"active": False}
    return {"active": True, **s.to_dict()}


@router.get("/surveillance/{session_id}")
async def get_session(session_id: str):
    s = get_active_session()
    if s and s.session_id == session_id:
        return s.to_dict()
    # fall back to DB record
    docs = await database.find_many("video_sessions", {"_id": session_id})
    if not docs:
        raise HTTPException(404, "Session not found")
    return docs[0]


@router.get("/surveillance/{session_id}/vehicles")
async def get_vehicles(session_id: str):
    s = get_active_session()
    if s and s.session_id == session_id:
        return list(s.tracked_vehicles.values())
    return []


@router.get("/surveillance/{session_id}/analytics")
async def get_session_analytics(session_id: str):
    s = get_active_session()
    if s and s.session_id == session_id:
        return s.analytics_series[-200:]
    stats = await database.find_many("traffic_stats", {"session_id": session_id}, limit=200)
    return stats


@router.get("/surveillance/{session_id}/incidents")
async def get_session_incidents(session_id: str):
    s = get_active_session()
    if s and s.session_id == session_id:
        return s.incidents
    return await database.find_many("incidents", {"session_id": session_id})


@router.get("/surveillance/{session_id}/violations")
async def get_session_violations(session_id: str):
    s = get_active_session()
    if s and s.session_id == session_id:
        return s.violations
    return await database.find_many("violations", {"session_id": session_id})


@router.get("/surveillance/{session_id}/alerts")
async def get_session_alerts(session_id: str):
    s = get_active_session()
    if s and s.session_id == session_id:
        return s.alerts
    return await database.find_many("alerts", {"session_id": session_id})


# ─────────────────────────────────────────────────────────────────────────────
# Calibration
# ─────────────────────────────────────────────────────────────────────────────

class CalibrationRequest(BaseModel):
    pixels_per_metre: float = 0.0


@router.post("/surveillance/{session_id}/calibrate")
async def calibrate(session_id: str, body: CalibrationRequest):
    session = _get_or_raise(session_id)
    session.pixels_per_metre = body.pixels_per_metre
    return {"pixels_per_metre": session.pixels_per_metre}


# ─────────────────────────────────────────────────────────────────────────────
# WebSocket
# ─────────────────────────────────────────────────────────────────────────────

@router.websocket("/ws/surveillance/{session_id}")
async def surveillance_ws(websocket: WebSocket, session_id: str):
    await websocket.accept()

    # Wait up to 10 s for the session to exist
    session = None
    for _ in range(100):
        s = get_active_session()
        if s and s.session_id == session_id:
            session = s
            break
        await asyncio.sleep(0.1)

    if session is None:
        await websocket.send_text(json.dumps({"type": "error", "message": "Session not found"}))
        await websocket.close()
        return

    # Send current state immediately
    await websocket.send_text(json.dumps({"type": "session_state", **session.to_dict()}))

    q = session.subscribe()
    try:
        while True:
            try:
                msg = await asyncio.wait_for(q.get(), timeout=15.0)
                await websocket.send_text(json.dumps(msg))
                if msg.get("type") in ("done", "error"):
                    break
            except asyncio.TimeoutError:
                # Send heartbeat
                await websocket.send_text(json.dumps({"type": "heartbeat", **session._tick_payload()}))
    except (WebSocketDisconnect, Exception):
        pass
    finally:
        session.unsubscribe(q)


# ─────────────────────────────────────────────────────────────────────────────
# Helper
# ─────────────────────────────────────────────────────────────────────────────

def _get_or_raise(session_id: str) -> SurveillanceSession:
    s = get_active_session()
    if s and s.session_id == session_id:
        return s
    raise HTTPException(404, f"Active session {session_id!r} not found")
