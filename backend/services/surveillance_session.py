"""
Central Surveillance Session Manager

ONE session at a time.  Manages the full lifecycle:
  upload → create session → background AI worker → WebSocket broadcast

The React frontend never controls YOLO — it only subscribes to events.
Navigation changes in React have zero effect on this module.
"""
import asyncio
import logging
import math
import os
import time
import uuid
from collections import deque
from datetime import datetime
from pathlib import Path
from statistics import median
from typing import Any, Dict, List, Optional, Set

import cv2

from ai.detector import detect_vehicles_with_tracking, get_device_info
from ai.traffic_analyzer import classify_congestion, compute_density
from ai.incident_detector import IncidentDetector
from ai.violation_detector import ViolationDetector
from database import db as database

logger = logging.getLogger(__name__)

# ── Tunable knobs ─────────────────────────────────────────────────────────────
PROCESS_EVERY_N   = int(os.getenv("PROCESS_EVERY_N", "3"))   # run YOLO 1-in-N frames
STATS_WRITE_EVERY = int(os.getenv("STATS_WRITE_EVERY", "5")) # DB write every N processed frames
SPEED_HISTORY_LEN = int(os.getenv("SPEED_HISTORY_LEN", "8")) # frames kept per vehicle for speed
COUNTING_LINE_Y   = float(os.getenv("COUNTING_LINE_Y", "0.5"))  # fraction of frame height

# ── Pixels-per-metre calibration (user-configurable at runtime) ───────────────
DEFAULT_PIXELS_PER_METRE = float(os.getenv("PIXELS_PER_METRE", "0"))   # 0 = not calibrated


class SurveillanceSession:
    """All state for one active surveillance session."""

    def __init__(self, session_id: str, video_path: str, filename: str = ""):
        self.session_id   = session_id
        self.video_path   = video_path
        self.filename     = filename
        self.status       = "idle"          # idle|processing|paused|stopped|completed|error
        self.error_msg    = ""

        # video meta
        self.source_fps   = 25.0
        self.total_frames = 0
        self.video_time   = 0.0             # current video timestamp (seconds)

        # performance
        self.ai_fps       = 0.0
        self.inference_ms = 0
        self.device       = "CPU"
        self.frames_processed = 0
        self.frames_skipped   = 0

        # traffic state
        self.active_vehicles   = 0
        self.total_unique_vehicles = 0
        self.cars         = 0
        self.trucks       = 0
        self.buses        = 0
        self.motorcycles  = 0
        self.bicycles     = 0
        self.average_speed = 0.0
        self.density      = 0.0
        self.congestion   = "LOW"

        # tracked vehicles: {track_id: {class, speed, conf, bbox, visible}}
        self.tracked_vehicles: Dict[int, Dict] = {}

        # unique IDs that have crossed the counting line
        self._counted_ids: Set[int] = set()

        # speed history: {track_id: deque([(video_time, cx, cy), ...])}
        self._speed_history: Dict[int, deque] = {}

        # calibration
        self.pixels_per_metre = DEFAULT_PIXELS_PER_METRE

        # events
        self.incidents: List[Dict]  = []
        self.violations: List[Dict] = []
        self.alerts: List[Dict]     = []

        # analytics time-series (for charts)
        self.analytics_series: List[Dict] = []

        # monitoring location (optional, for Live Map)
        self.location: Dict = {}

        # websocket subscribers
        self._subscribers: Set[asyncio.Queue] = set()

        # worker task handle
        self._task: Optional[asyncio.Task] = None
        self._paused = asyncio.Event()
        self._paused.set()   # not paused initially

        # internal helpers
        self._incident_det  = IncidentDetector()
        self._violation_det = ViolationDetector()
        self._ai_fps_times: deque = deque(maxlen=30)

        # periodic DB snapshot counter
        self._stats_counter = 0

    # ── Subscriber management ────────────────────────────────────────────────

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=60)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue):
        self._subscribers.discard(q)

    async def _broadcast(self, msg: Dict):
        dead = set()
        for q in self._subscribers:
            try:
                q.put_nowait(msg)
            except asyncio.QueueFull:
                dead.add(q)
        for q in dead:
            self._subscribers.discard(q)

    # ── State snapshot ───────────────────────────────────────────────────────

    def to_dict(self) -> Dict:
        return {
            "session_id":         self.session_id,
            "filename":           self.filename,
            "status":             self.status,
            "video_time":         round(self.video_time, 2),
            "source_fps":         round(self.source_fps, 1),
            "ai_fps":             round(self.ai_fps, 1),
            "inference_ms":       self.inference_ms,
            "device":             self.device,
            "frames_processed":   self.frames_processed,
            "frames_skipped":     self.frames_skipped,
            "active_vehicles":    self.active_vehicles,
            "total_unique_vehicles": self.total_unique_vehicles,
            "cars":               self.cars,
            "trucks":             self.trucks,
            "buses":              self.buses,
            "motorcycles":        self.motorcycles,
            "bicycles":           self.bicycles,
            "average_speed":      round(self.average_speed, 1),
            "density":            round(self.density, 1),
            "congestion":         self.congestion,
            "location":           self.location,
            "pixels_per_metre":   self.pixels_per_metre,
            "tracked_vehicles":   list(self.tracked_vehicles.values()),
            "incidents":          self.incidents[-20:],
            "violations":         self.violations[-20:],
            "alerts":             self.alerts[-20:],
        }

    # ── Worker ───────────────────────────────────────────────────────────────

    async def start(self):
        if self._task and not self._task.done():
            return
        self.status = "processing"
        self._task = asyncio.create_task(self._run())

    def pause(self):
        self._paused.clear()
        self.status = "paused"

    def resume(self):
        self._paused.set()
        self.status = "processing"

    def stop(self):
        self.status = "stopped"
        if self._task:
            self._task.cancel()

    async def _run(self):
        source = (
            int(self.video_path)
            if isinstance(self.video_path, str) and self.video_path.isdigit()
            else self.video_path
        )
        cap = cv2.VideoCapture(source)
        if not cap.isOpened():
            self.status = "error"
            self.error_msg = f"Cannot open: {self.video_path}"
            await self._broadcast({"type": "error", "message": self.error_msg})
            return

        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        self.source_fps   = fps
        self.total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 0
        self.device       = get_device_info()
        frame_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 480

        frame_idx  = 0
        proc_count = 0

        # counting line: horizontal line at COUNTING_LINE_Y fraction of frame height
        count_line_y = int(frame_h * COUNTING_LINE_Y)

        # previous centres for counting-line crossing detection
        prev_cy: Dict[int, float] = {}

        try:
            while self.status in ("processing", "paused"):
                await self._paused.wait()

                ret, frame = cap.read()
                if not ret:
                    break

                frame_idx += 1
                self.video_time = frame_idx / fps

                # decide whether to run inference
                run_inference = (frame_idx % PROCESS_EVERY_N == 0)

                if not run_inference:
                    self.frames_skipped += 1
                    # still broadcast a lightweight tick so the frontend knows
                    # the video is progressing (no detection data update)
                    if frame_idx % 5 == 0:
                        await self._broadcast({"type": "tick", **self._tick_payload()})
                    await asyncio.sleep(0)
                    continue

                # ── YOLO inference ───────────────────────────────────────────
                t0 = time.perf_counter()
                detections = detect_vehicles_with_tracking(frame)
                elapsed = time.perf_counter() - t0
                self.inference_ms = int(elapsed * 1000)
                self._ai_fps_times.append(time.time())
                if len(self._ai_fps_times) >= 2:
                    span = self._ai_fps_times[-1] - self._ai_fps_times[0]
                    self.ai_fps = round((len(self._ai_fps_times) - 1) / span, 1) if span > 0 else 0

                proc_count += 1
                self.frames_processed += 1

                # ── Update tracked vehicles & speed ──────────────────────────
                self._update_tracks(detections, frame_idx, fps)

                # ── Counting line ─────────────────────────────────────────────
                for det in detections:
                    tid = det.get("track_id", -1)
                    if tid < 0:
                        continue
                    cx = (det["bbox"][0] + det["bbox"][2]) / 2
                    cy = (det["bbox"][1] + det["bbox"][3]) / 2
                    if tid in prev_cy:
                        crossed = (
                            (prev_cy[tid] < count_line_y <= cy) or
                            (prev_cy[tid] > count_line_y >= cy)
                        )
                        if crossed and tid not in self._counted_ids:
                            self._counted_ids.add(tid)
                    prev_cy[tid] = cy

                self.total_unique_vehicles = len(self._counted_ids) or max(
                    len(self.tracked_vehicles), self.total_unique_vehicles
                )

                # ── Traffic stats ─────────────────────────────────────────────
                v_count = len(detections)
                self.active_vehicles  = v_count
                self.congestion       = classify_congestion(v_count)
                self.density          = compute_density(v_count)
                self._refresh_type_counts()
                self._refresh_avg_speed()

                # ── Incident / violation ──────────────────────────────────────
                incident  = self._incident_det.update(detections, frame_idx)
                violation = self._violation_det.update(detections, frame_idx)

                if incident:
                    incident["session_id"] = self.session_id
                    self.incidents.append(incident)
                    await database.insert_one("incidents", incident)
                    alert = _build_alert(incident)
                    self.alerts.append(alert)
                    await database.insert_one("alerts", alert)

                if violation:
                    violation["session_id"] = self.session_id
                    self.violations.append(violation)
                    await database.insert_one("violations", violation)

                # ── Analytics snapshot ────────────────────────────────────────
                self._stats_counter += 1
                if self._stats_counter % STATS_WRITE_EVERY == 0:
                    snap = {
                        "session_id":  self.session_id,
                        "timestamp":   datetime.utcnow().isoformat(),
                        "video_time":  round(self.video_time, 2),
                        "vehicle_count": v_count,
                        "density":     self.density,
                        "congestion_level": self.congestion,
                        "average_speed": self.average_speed,
                        "frame_idx":   frame_idx,
                        "location":    self.location or {"lat": 28.6139, "lng": 77.2090, "name": "Monitoring Zone"},
                    }
                    await database.insert_one("traffic_stats", snap)
                    self.analytics_series.append(snap)
                    if len(self.analytics_series) > 300:
                        self.analytics_series = self.analytics_series[-300:]

                # ── Build detection payload (lightweight — no image) ──────────
                det_payload = [
                    {
                        "track_id":   d.get("track_id", -1),
                        "class":      d["class_name"],
                        "confidence": d["confidence"],
                        "bbox":       {"x1": d["bbox"][0], "y1": d["bbox"][1],
                                       "x2": d["bbox"][2], "y2": d["bbox"][3]},
                        "speed":      d.get("speed", None),
                        "speed_status": d.get("speed_status", "none"),
                    }
                    for d in detections
                ]

                msg = {
                    "type":          "traffic_update",
                    "video_time":    round(self.video_time, 2),
                    "frame_idx":     frame_idx,
                    "total_frames":  self.total_frames,
                    "source_fps":    round(self.source_fps, 1),
                    "ai_fps":        self.ai_fps,
                    "inference_ms":  self.inference_ms,
                    "device":        self.device,
                    "frames_processed": self.frames_processed,
                    "frames_skipped":   self.frames_skipped,
                    "active_vehicles":  self.active_vehicles,
                    "total_unique_vehicles": self.total_unique_vehicles,
                    "cars":          self.cars,
                    "trucks":        self.trucks,
                    "buses":         self.buses,
                    "motorcycles":   self.motorcycles,
                    "bicycles":      self.bicycles,
                    "average_speed": round(self.average_speed, 1),
                    "density":       round(self.density, 1),
                    "congestion":    self.congestion,
                    "detections":    det_payload,
                    "tracked_vehicles": list(self.tracked_vehicles.values()),
                    "incident":      incident,
                    "violation":     violation,
                }
                await self._broadcast(msg)
                await asyncio.sleep(0)  # yield event loop

        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.exception("Surveillance worker error")
            self.status = "error"
            self.error_msg = str(exc)
            await self._broadcast({"type": "error", "message": str(exc)})
        finally:
            cap.release()
            if self.status not in ("stopped", "error"):
                self.status = "completed"
            await self._broadcast({"type": "done", "status": self.status})
            await database.update_one("video_sessions", self.session_id, {
                "status": self.status,
                "end_time": datetime.utcnow().isoformat(),
                "total_frames": frame_idx if 'frame_idx' in dir() else 0,
                "total_unique_vehicles": self.total_unique_vehicles,
            })

    # ── Track & speed helpers ────────────────────────────────────────────────

    def _update_tracks(self, detections: List[Dict], frame_idx: int, fps: float):
        video_time = frame_idx / fps
        current_ids = set()

        for det in detections:
            tid = det.get("track_id", -1)
            if tid < 0:
                continue
            current_ids.add(tid)

            cx = (det["bbox"][0] + det["bbox"][2]) / 2
            cy = (det["bbox"][1] + det["bbox"][3]) / 2

            # Speed history
            if tid not in self._speed_history:
                self._speed_history[tid] = deque(maxlen=SPEED_HISTORY_LEN)
            self._speed_history[tid].append((video_time, cx, cy))

            speed, speed_status = self._estimate_speed(tid)
            det["speed"] = speed
            det["speed_status"] = speed_status

            self.tracked_vehicles[tid] = {
                "track_id":    tid,
                "class":       det["class_name"],
                "confidence":  det["confidence"],
                "bbox":        {"x1": det["bbox"][0], "y1": det["bbox"][1],
                                "x2": det["bbox"][2], "y2": det["bbox"][3]},
                "speed":       speed,
                "speed_status": speed_status,
                "visible":     True,
            }

        # mark disappeared vehicles
        for tid in list(self.tracked_vehicles.keys()):
            if tid not in current_ids:
                self.tracked_vehicles[tid]["visible"] = False

    def _estimate_speed(self, track_id: int):
        hist = self._speed_history.get(track_id)
        if not hist or len(hist) < 2:
            return None, "none"

        # Use oldest + newest point in history window
        t0, x0, y0 = hist[0]
        t1, x1, y1 = hist[-1]
        dt = t1 - t0  # VIDEO time delta — NOT wall-clock
        if dt <= 0:
            return None, "none"

        dx = x1 - x0
        dy = y1 - y0
        pixel_dist = math.sqrt(dx * dx + dy * dy)

        if self.pixels_per_metre > 0:
            dist_m = pixel_dist / self.pixels_per_metre
            speed_ms = dist_m / dt
            speed_kmh = speed_ms * 3.6
            # Sanity check — cap at 200 km/h
            if speed_kmh > 200:
                return None, "none"
            # Smooth over recent estimates
            speeds = []
            for i in range(1, len(hist)):
                _t0, _x0, _y0 = hist[i - 1]
                _t1, _x1, _y1 = hist[i]
                _dt = _t1 - _t0
                if _dt > 0:
                    _d = math.sqrt((_x1 - _x0) ** 2 + (_y1 - _y0) ** 2)
                    _s = (_d / self.pixels_per_metre) / _dt * 3.6
                    speeds.append(_s)
            if speeds:
                smooth = median(speeds)
                if smooth <= 200:
                    return round(smooth, 1), "estimated"
            return round(speed_kmh, 1), "estimated"
        else:
            # No calibration — return relative speed in px/s
            px_per_s = pixel_dist / dt
            return round(px_per_s, 1), "relative_px_s"

    def _refresh_type_counts(self):
        self.cars        = 0
        self.trucks      = 0
        self.buses       = 0
        self.motorcycles = 0
        self.bicycles    = 0
        for v in self.tracked_vehicles.values():
            if not v.get("visible"):
                continue
            cls = v.get("class", "")
            if cls == "car":         self.cars        += 1
            elif cls == "truck":     self.trucks      += 1
            elif cls == "bus":       self.buses       += 1
            elif cls == "motorcycle":self.motorcycles += 1
            elif cls == "bicycle":   self.bicycles    += 1

    def _refresh_avg_speed(self):
        speeds = [
            v["speed"] for v in self.tracked_vehicles.values()
            if v.get("visible") and v.get("speed") is not None
            and v.get("speed_status") == "estimated"
        ]
        self.average_speed = round(sum(speeds) / len(speeds), 1) if speeds else 0.0

    def _tick_payload(self) -> Dict:
        return {
            "video_time":    round(self.video_time, 2),
            "active_vehicles": self.active_vehicles,
            "total_unique_vehicles": self.total_unique_vehicles,
            "congestion":    self.congestion,
            "density":       round(self.density, 1),
            "average_speed": round(self.average_speed, 1),
        }


def _build_alert(incident: Dict) -> Dict:
    return {
        "_id":        str(uuid.uuid4()),
        "alert_type": "Traffic Incident",
        "message":    f"{incident.get('incident_type','Incident')} — {incident.get('description','')}",
        "timestamp":  datetime.utcnow().isoformat(),
        "location":   incident.get("location", {}),
        "severity":   incident.get("severity", "MEDIUM"),
        "status":     "Active",
        "incident_id": incident.get("_id"),
        "session_id": incident.get("session_id"),
    }


# ─────────────────────────────────────────────────────────────────────────────
# Global singleton — ONE active session at a time
# ─────────────────────────────────────────────────────────────────────────────
_active_session: Optional[SurveillanceSession] = None


def get_active_session() -> Optional[SurveillanceSession]:
    return _active_session


def create_session(session_id: str, video_path: str, filename: str = "") -> SurveillanceSession:
    global _active_session
    if _active_session and _active_session.status == "processing":
        _active_session.stop()
    _active_session = SurveillanceSession(session_id, video_path, filename)
    return _active_session


def clear_active_session():
    global _active_session
    if _active_session:
        _active_session.stop()
    _active_session = None
