"""Dashboard aggregation route."""
from fastapi import APIRouter
from datetime import datetime
from database.db import find_many, get_store

router = APIRouter()


@router.get("/dashboard")
async def get_dashboard():
    stats = await find_many("traffic_stats", limit=100)
    incidents = await find_many("incidents", limit=500)
    violations = await find_many("violations", limit=500)
    alerts = await find_many("alerts", limit=500)

    # Aggregations
    active_alerts = [a for a in alerts if a.get("status") == "Active"]
    active_incidents = [i for i in incidents if i.get("status") == "Active"]

    # Latest traffic stat
    latest = stats[0] if stats else {"vehicle_count": 0, "congestion_level": "LOW", "density": 0}

    # Avg vehicle count
    avg_count = round(
        sum(s.get("vehicle_count", 0) for s in stats) / max(len(stats), 1), 1
    )

    # Vehicle type distribution — aggregate from store detections
    detections = await find_many("traffic_stats", limit=200)
    type_dist = {"car": 0, "bus": 0, "truck": 0, "motorcycle": 0, "bicycle": 0}

    # Recent time series (last 24 data points)
    def _fmt_time(ts: str) -> str:
        try:
            return ts[11:16]  # HH:MM from ISO string
        except Exception:
            return ts

    series = [
        {
            "time": _fmt_time(s.get("timestamp", "")),
            "count": s.get("vehicle_count", 0),
            "density": s.get("density", 0),
            "congestion": s.get("congestion_level", "LOW"),
        }
        for s in reversed(stats[:24])
    ]

    congestion_dist = {"LOW": 0, "MODERATE": 0, "HIGH": 0, "SEVERE": 0}
    for s in stats:
        lvl = s.get("congestion_level", "LOW")
        congestion_dist[lvl] = congestion_dist.get(lvl, 0) + 1

    incident_types = {}
    for inc in incidents:
        t = inc.get("incident_type", "Other")
        incident_types[t] = incident_types.get(t, 0) + 1

    return {
        "kpis": {
            "vehicles_detected": sum(s.get("vehicle_count", 0) for s in stats[:10]),
            "active_vehicles": latest.get("vehicle_count", 0),
            "traffic_density": latest.get("density", 0),
            "congestion_level": latest.get("congestion_level", "LOW"),
            "accidents_detected": len([i for i in incidents if "Accident" in i.get("incident_type", "") or "Collision" in i.get("incident_type", "")]),
            "traffic_violations": len(violations),
            "active_alerts": len(active_alerts),
            "avg_vehicle_count": avg_count,
        },
        "time_series": series,
        "congestion_distribution": congestion_dist,
        "incident_types": incident_types,
        "recent_incidents": incidents[:5],
        "recent_alerts": active_alerts[:5],
        "system_status": {
            "ai_monitoring": False,
            "db_connected": True,
            "timestamp": datetime.utcnow().isoformat(),
        },
    }
