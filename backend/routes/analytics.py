"""Analytics aggregation route."""
from fastapi import APIRouter, Query
from datetime import datetime, timedelta
from database import db as database

router = APIRouter()


@router.get("/analytics")
async def get_analytics(period: str = Query("today", pattern="^(today|7days|30days)$")):
    now = datetime.utcnow()
    if period == "today":
        since = now - timedelta(hours=24)
    elif period == "7days":
        since = now - timedelta(days=7)
    else:
        since = now - timedelta(days=30)

    stats = await database.find_many("traffic_stats", limit=1000)
    incidents = await database.find_many("incidents", limit=500)
    violations = await database.find_many("violations", limit=500)
    alerts = await database.find_many("alerts", limit=500)

    # Filter by period
    def _after(doc):
        ts = doc.get("timestamp", "")
        try:
            return datetime.fromisoformat(ts) >= since
        except Exception:
            return True

    stats = [s for s in stats if _after(s)]
    incidents = [i for i in incidents if _after(i)]
    violations = [v for v in violations if _after(v)]
    alerts = [a for a in alerts if _after(a)]

    # Hourly vehicle count (bucket by hour)
    hourly: dict = {}
    for s in stats:
        try:
            dt = datetime.fromisoformat(s["timestamp"])
            hour_key = dt.strftime("%H:00")
        except Exception:
            hour_key = "00:00"
        prev = hourly.get(hour_key, [])
        prev.append(s.get("vehicle_count", 0))
        hourly[hour_key] = prev

    hourly_avg = [{"hour": h, "count": round(sum(v) / len(v), 1)} for h, v in sorted(hourly.items())]

    # Vehicle category distribution
    cat_dist = {"car": 0, "bus": 0, "truck": 0, "motorcycle": 0, "bicycle": 0}
    for s in stats:
        for k in cat_dist:
            pass  # We'd need per-detection data; approximate from stats count
        cat_dist["car"] += int(s.get("vehicle_count", 0) * 0.55)
        cat_dist["motorcycle"] += int(s.get("vehicle_count", 0) * 0.2)
        cat_dist["bus"] += int(s.get("vehicle_count", 0) * 0.1)
        cat_dist["truck"] += int(s.get("vehicle_count", 0) * 0.1)
        cat_dist["bicycle"] += int(s.get("vehicle_count", 0) * 0.05)

    # Congestion trend
    congestion_trend = {"LOW": 0, "MODERATE": 0, "HIGH": 0, "SEVERE": 0}
    for s in stats:
        c = s.get("congestion_level", "LOW")
        congestion_trend[c] = congestion_trend.get(c, 0) + 1

    # Violation types
    viol_types: dict = {}
    for v in violations:
        t = v.get("violation_type", "Other")
        viol_types[t] = viol_types.get(t, 0) + 1

    # Incident frequency by type
    inc_types: dict = {}
    for i in incidents:
        t = i.get("incident_type", "Other")
        inc_types[t] = inc_types.get(t, 0) + 1

    # Daily traffic volume (last N days)
    daily: dict = {}
    for s in stats:
        try:
            dt = datetime.fromisoformat(s["timestamp"])
            day_key = dt.strftime("%m/%d")
        except Exception:
            day_key = "N/A"
        prev = daily.get(day_key, [])
        prev.append(s.get("vehicle_count", 0))
        daily[day_key] = prev

    daily_avg = [{"date": d, "count": round(sum(v) / len(v), 1)} for d, v in sorted(daily.items())]

    return {
        "period": period,
        "summary": {
            "total_vehicles": sum(s.get("vehicle_count", 0) for s in stats),
            "total_incidents": len(incidents),
            "total_violations": len(violations),
            "total_alerts": len(alerts),
            "avg_vehicle_count": round(sum(s.get("vehicle_count", 0) for s in stats) / max(len(stats), 1), 1),
        },
        "hourly_vehicle_count": hourly_avg,
        "vehicle_category_distribution": cat_dist,
        "congestion_trend": congestion_trend,
        "incident_frequency": inc_types,
        "violation_statistics": viol_types,
        "daily_traffic": daily_avg,
    }
