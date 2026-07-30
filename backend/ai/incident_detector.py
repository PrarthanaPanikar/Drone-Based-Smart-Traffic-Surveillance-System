"""
Heuristic incident detector.
Clearly labelled as prototype/heuristic — NOT a trained accident classifier.

Detects suspicious patterns:
  • Stationary vehicles for > N frames
  • Abnormal vehicle cluster density
  • Sudden disappearance of multiple tracked vehicles
"""
import uuid
from datetime import datetime
from typing import Dict, List, Tuple, Optional
from collections import defaultdict


class IncidentDetector:
    def __init__(self,
                 stationary_threshold: int = 30,
                 cluster_threshold: float = 0.35,
                 disappear_threshold: int = 5):
        self.stationary_threshold = stationary_threshold
        self.cluster_threshold = cluster_threshold
        self.disappear_threshold = disappear_threshold

        self._position_history: Dict[int, List[Tuple[float, float]]] = defaultdict(list)
        self._last_seen: Dict[int, int] = {}
        self._frame_count = 0
        self._active_ids_prev: set = set()

    def _centre(self, bbox) -> Tuple[float, float]:
        x1, y1, x2, y2 = bbox
        return ((x1 + x2) / 2, (y1 + y2) / 2)

    def _moved(self, positions: list, threshold: float = 15.0) -> bool:
        if len(positions) < 2:
            return True
        px, py = positions[-1]
        ox, oy = positions[0]
        return ((px - ox) ** 2 + (py - oy) ** 2) ** 0.5 > threshold

    def _bbox_overlap(self, a, b) -> float:
        """IoU between two bboxes."""
        ax1, ay1, ax2, ay2 = a
        bx1, by1, bx2, by2 = b
        ix1, iy1 = max(ax1, bx1), max(ay1, by1)
        ix2, iy2 = min(ax2, bx2), min(ay2, by2)
        iw, ih = max(0, ix2 - ix1), max(0, iy2 - iy1)
        inter = iw * ih
        if inter == 0:
            return 0.0
        area_a = (ax2 - ax1) * (ay2 - ay1)
        area_b = (bx2 - bx1) * (by2 - by1)
        return inter / (area_a + area_b - inter + 1e-6)

    def update(self, detections: List[Dict], frame_idx: int) -> Optional[Dict]:
        """
        Process one frame's detections.
        Returns an incident dict if a suspicious event is found, else None.
        """
        self._frame_count = frame_idx
        current_ids = set()

        for det in detections:
            tid = det.get("track_id", -1)
            if tid < 0:
                continue
            current_ids.add(tid)
            self._last_seen[tid] = frame_idx
            cx, cy = self._centre(det["bbox"])
            hist = self._position_history[tid]
            hist.append((cx, cy))
            if len(hist) > self.stationary_threshold + 5:
                hist.pop(0)

        # Check 1: stationary vehicles
        for tid, hist in self._position_history.items():
            if tid not in current_ids:
                continue
            if (len(hist) >= self.stationary_threshold and
                    not self._moved(hist[-self.stationary_threshold:])):
                return self._make_incident(
                    "Stationary Vehicle (Possible Breakdown/Accident)",
                    "MEDIUM",
                    confidence=0.68,
                    vehicle_count=len(current_ids),
                )

        # Check 2: bbox cluster (vehicles overlapping)
        bboxes = [d["bbox"] for d in detections if d.get("track_id", -1) >= 0]
        overlap_count = 0
        for i in range(len(bboxes)):
            for j in range(i + 1, len(bboxes)):
                if self._bbox_overlap(bboxes[i], bboxes[j]) > self.cluster_threshold:
                    overlap_count += 1
        if overlap_count >= 2:
            return self._make_incident(
                "Multi-Vehicle Cluster (Possible Collision)",
                "HIGH",
                confidence=0.72,
                vehicle_count=len(current_ids),
            )

        # Check 3: sudden disappearance
        disappeared = self._active_ids_prev - current_ids
        if len(disappeared) >= self.disappear_threshold:
            return self._make_incident(
                "Sudden Traffic Stoppage",
                "MEDIUM",
                confidence=0.60,
                vehicle_count=len(current_ids),
            )

        self._active_ids_prev = current_ids
        return None

    def _make_incident(self, incident_type: str, severity: str,
                       confidence: float, vehicle_count: int) -> Dict:
        return {
            "_id": str(uuid.uuid4()),
            "incident_type": incident_type,
            "timestamp": datetime.utcnow().isoformat(),
            "severity": severity,
            "status": "Active",
            "vehicle_count": vehicle_count,
            "confidence_score": confidence,
            "description": "Heuristic prototype detection — not a trained accident classifier",
            "location": {"lat": 28.6139, "lng": 77.2090, "name": "Monitoring Zone"},
        }

    def reset(self):
        self._position_history.clear()
        self._last_seen.clear()
        self._active_ids_prev = set()
        self._frame_count = 0
