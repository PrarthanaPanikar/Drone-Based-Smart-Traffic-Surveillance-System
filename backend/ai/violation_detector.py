"""
Heuristic violation detector — prototype simulation.
Clearly labelled as demo/heuristic functionality.
"""
import uuid
import random
from datetime import datetime
from typing import Dict, List, Optional


VIOLATION_TYPES = [
    "Wrong-way Driving",
    "Illegal Parking",
    "Lane Violation",
    "Restricted Zone Entry",
    "Red-light Violation",
]


class ViolationDetector:
    def __init__(self, trigger_interval: int = 90):
        """
        trigger_interval: how many frames between simulated violations.
        In a real system this would use zone polygons and direction vectors.
        """
        self.trigger_interval = trigger_interval
        self._frame_count = 0
        self._last_trigger = -trigger_interval

    def update(self, detections: List[Dict], frame_idx: int) -> Optional[Dict]:
        self._frame_count = frame_idx

        # Simulate a violation every N frames
        if frame_idx - self._last_trigger < self.trigger_interval:
            return None
        if not detections:
            return None

        self._last_trigger = frame_idx
        det = random.choice(detections)
        return {
            "_id": str(uuid.uuid4()),
            "violation_type": random.choice(VIOLATION_TYPES),
            "timestamp": datetime.utcnow().isoformat(),
            "vehicle_type": det.get("class_name", "car"),
            "vehicle_id": det.get("track_id", random.randint(1, 99)),
            "location": {"lat": 28.6139, "lng": 77.2090, "name": "Monitoring Zone"},
            "confidence_score": round(random.uniform(0.6, 0.88), 2),
            "status": "Pending",
            "note": "Simulated/heuristic — prototype demo violation",
        }

    def reset(self):
        self._frame_count = 0
        self._last_trigger = -self.trigger_interval
