"""
Traffic density analyser — converts vehicle counts to congestion levels.
Thresholds are configurable via environment variables.
"""
import os
from typing import Dict, Tuple

LOW_MAX = int(os.getenv("DENSITY_LOW_MAX", 10))
MODERATE_MAX = int(os.getenv("DENSITY_MODERATE_MAX", 25))
HIGH_MAX = int(os.getenv("DENSITY_HIGH_MAX", 40))


def classify_congestion(vehicle_count: int) -> str:
    if vehicle_count <= LOW_MAX:
        return "LOW"
    elif vehicle_count <= MODERATE_MAX:
        return "MODERATE"
    elif vehicle_count <= HIGH_MAX:
        return "HIGH"
    return "SEVERE"


def compute_density(vehicle_count: int, frame_area_px: int = 307200) -> float:
    """Return a 0-100 density percentage (vehicles per normalised area)."""
    ref_vehicles = HIGH_MAX + 1  # ~41 vehicles = 100 %
    pct = min(vehicle_count / ref_vehicles * 100, 100)
    return round(pct, 1)


def get_traffic_summary(vehicle_counts: list) -> Dict:
    if not vehicle_counts:
        return {"avg": 0, "max": 0, "min": 0, "congestion_level": "LOW", "density": 0}
    avg = sum(vehicle_counts) / len(vehicle_counts)
    latest = vehicle_counts[-1]
    return {
        "avg": round(avg, 1),
        "max": max(vehicle_counts),
        "min": min(vehicle_counts),
        "congestion_level": classify_congestion(latest),
        "density": compute_density(latest),
    }
