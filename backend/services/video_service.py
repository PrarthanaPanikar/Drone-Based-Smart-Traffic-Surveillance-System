"""Video processing service — orchestrates YOLO + incident + violation detectors."""
import asyncio
import base64
import os
import uuid
import logging
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, AsyncIterator

import cv2
import numpy as np

from ai.detector import detect_vehicles, draw_detections
from ai.traffic_analyzer import classify_congestion, compute_density
from ai.incident_detector import IncidentDetector
from ai.violation_detector import ViolationDetector
from database import db as database

logger = logging.getLogger(__name__)

UPLOADS_DIR = Path("uploads")
UPLOADS_DIR.mkdir(exist_ok=True)

# ── Speed / accuracy trade-off knobs (all overridable via .env) ───────────────
# PROCESS_EVERY_N  — only run YOLO on 1 in N decoded frames.
#   3  → fast (default for low-end hardware)
#   6  → balanced (recommended for 60 fps drone footage)
#   10 → maximum speed (light CPU, quick scan)
PROCESS_EVERY_N = int(os.getenv("PROCESS_EVERY_N", 6))

# JPEG quality for the annotated preview frame sent to the browser.
# 50–60 is visually fine over SSE; higher wastes bandwidth and CPU.
JPEG_QUALITY = int(os.getenv("JPEG_QUALITY", 50))

# Max pixel dimension of the annotated preview frame sent over SSE.
# Full-res frames are expensive to JPEG-encode; 960px wide is plenty for the UI.
PREVIEW_MAX_DIM = int(os.getenv("PREVIEW_MAX_DIM", 960))

# Write a traffic_stats record every N *processed* frames (not every frame).
# Keeps DB writes from saturating the async loop at high FPS.
STATS_WRITE_EVERY = int(os.getenv("STATS_WRITE_EVERY", 5))


class VideoProcessor:
    def __init__(self):
        self.incident_det = IncidentDetector()
        self.violation_det = ViolationDetector()
        self._running = False
        self._session_id: str = ""

    def reset(self):
        self.incident_det.reset()
        self.violation_det.reset()
        self._running = False

    async def process_video(self, video_path, session_id: str) -> AsyncIterator[Dict]:
        """
        Async generator that yields result dicts for each processed frame.

        video_path can be:
          - str path to an uploaded video file  (pre-recorded / dataset)
          - int  e.g. 0                         (local webcam)
          - str RTSP/HTTP URL                   (IP camera / drone live feed)
        """
        self._running = True
        self._session_id = session_id

        # Resolve source — webcam index must be an int for OpenCV
        source = int(video_path) if isinstance(video_path, str) and str(video_path).isdigit() else video_path
        cap = cv2.VideoCapture(source)

        if not cap.isOpened():
            yield {"error": f"Cannot open source: {video_path}"}
            return

        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 0
        is_live = (total_frames == 0)   # True for webcam / RTSP streams
        frame_idx = 0
        vehicle_counts = []
        all_detections = []

        processed_count = 0

        try:
            while self._running:
                ret, frame = cap.read()
                if not ret:
                    break

                frame_idx += 1
                # Skip frames that fall outside the processing window
                if frame_idx % PROCESS_EVERY_N != 0:
                    continue

                processed_count += 1

                # ── Run YOLO detection ────────────────────────────────────────
                # detector.py pre-scales the frame internally (YOLO_MAX_DIM)
                # so we don't need to resize here for inference.
                detections = detect_vehicles(frame)
                all_detections.extend(detections)

                # ── Traffic stats ─────────────────────────────────────────────
                v_count = len(detections)
                vehicle_counts.append(v_count)
                congestion = classify_congestion(v_count)
                density = compute_density(v_count)

                # ── Incident heuristic ────────────────────────────────────────
                incident = self.incident_det.update(detections, frame_idx)
                if incident:
                    incident["session_id"] = session_id
                    await database.insert_one("incidents", incident)
                    await _maybe_create_alert(incident)

                # ── Violation heuristic ───────────────────────────────────────
                violation = self.violation_det.update(detections, frame_idx)
                if violation:
                    violation["session_id"] = session_id
                    await database.insert_one("violations", violation)

                # ── Throttled DB write ────────────────────────────────────────
                # Write traffic_stats every STATS_WRITE_EVERY processed frames
                # instead of every single frame — prevents DB saturation.
                if processed_count % STATS_WRITE_EVERY == 0:
                    stat_doc = {
                        "session_id": session_id,
                        "timestamp": datetime.utcnow().isoformat(),
                        "vehicle_count": v_count,
                        "density": density,
                        "congestion_level": congestion,
                        "frame_idx": frame_idx,
                        "location": {"lat": 28.6139, "lng": 77.2090, "name": "Monitoring Zone"},
                    }
                    await database.insert_one("traffic_stats", stat_doc)

                # ── Annotate + encode preview frame ───────────────────────────
                # Downscale to PREVIEW_MAX_DIM before JPEG encoding:
                # encoding a 4K frame is expensive and the browser doesn't need it.
                annotated = draw_detections(frame.copy(), detections)
                h, w = annotated.shape[:2]
                longest = max(h, w)
                if longest > PREVIEW_MAX_DIM:
                    scale = PREVIEW_MAX_DIM / longest
                    annotated = cv2.resize(
                        annotated,
                        (int(w * scale), int(h * scale)),
                        interpolation=cv2.INTER_LINEAR,
                    )
                _, buf = cv2.imencode(
                    ".jpg", annotated,
                    [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY],
                )
                b64 = base64.b64encode(buf.tobytes()).decode()

                # ── Yield progress result ─────────────────────────────────────
                vehicle_type_counts = _count_types(detections)
                result = {
                    "frame_idx": frame_idx,
                    "total_frames": total_frames,
                    "progress": round(frame_idx / total_frames * 100, 1) if total_frames else -1,
                    "is_live": is_live,
                    "vehicle_count": v_count,
                    "congestion_level": congestion,
                    "density": density,
                    "detections": detections,
                    "vehicle_types": vehicle_type_counts,
                    "incident": incident,
                    "violation": violation,
                    "frame_b64": b64,
                    "fps": fps,
                }
                yield result
                await asyncio.sleep(0)  # yield event-loop control to asyncio

        finally:
            cap.release()
            self._running = False
            # Store session summary
            await database.update_one("video_sessions", session_id, {
                "status": "completed",
                "end_time": datetime.utcnow().isoformat(),
                "total_frames": frame_idx,
                "avg_vehicles": round(sum(vehicle_counts) / len(vehicle_counts), 1) if vehicle_counts else 0,
            })


def _count_types(detections) -> Dict[str, int]:
    counts = {"car": 0, "bus": 0, "truck": 0, "motorcycle": 0, "bicycle": 0}
    for d in detections:
        cls = d.get("class_name", "car")
        if cls in counts:
            counts[cls] += 1
        else:
            counts["car"] += 1
    return counts


async def _maybe_create_alert(incident: Dict):
    severity = incident.get("severity", "MEDIUM")
    alert_type = "Possible Accident" if "Accident" in incident.get("incident_type", "") else "Traffic Incident"
    alert = {
        "_id": str(uuid.uuid4()),
        "alert_type": alert_type,
        "message": f"{incident.get('incident_type','Incident')} detected - {incident.get('description','')}",
        "timestamp": datetime.utcnow().isoformat(),
        "location": incident.get("location", {}),
        "severity": severity,
        "status": "Active",
        "incident_id": incident.get("_id"),
    }
    await database.insert_one("alerts", alert)


# ── Module-level singleton ────────────────────────────────────────────────────
_processors: Dict[str, VideoProcessor] = {}


def get_processor(session_id: str) -> VideoProcessor:
    if session_id not in _processors:
        _processors[session_id] = VideoProcessor()
    return _processors[session_id]


def stop_processor(session_id: str):
    if session_id in _processors:
        _processors[session_id]._running = False
