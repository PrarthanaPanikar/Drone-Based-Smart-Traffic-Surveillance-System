"""CSV report generation route."""
import csv
import io
from datetime import datetime

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from database import db as database

router = APIRouter()


def _csv_response(rows: list, fieldnames: list, filename: str) -> StreamingResponse:
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        # Flatten nested location
        if isinstance(row.get("location"), dict):
            row["location"] = row["location"].get("name", str(row["location"]))
        writer.writerow(row)
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/reports/detections")
async def report_detections():
    data = await database.find_many("traffic_stats", limit=5000)
    fields = ["timestamp", "vehicle_count", "density", "congestion_level", "location"]
    return _csv_response(data, fields, f"detections_{datetime.utcnow().date()}.csv")


@router.get("/reports/incidents")
async def report_incidents():
    data = await database.find_many("incidents", limit=5000)
    fields = ["_id", "incident_type", "timestamp", "severity", "status",
              "vehicle_count", "confidence_score", "location", "description"]
    return _csv_response(data, fields, f"incidents_{datetime.utcnow().date()}.csv")


@router.get("/reports/violations")
async def report_violations():
    data = await database.find_many("violations", limit=5000)
    fields = ["_id", "violation_type", "timestamp", "vehicle_type",
              "vehicle_id", "status", "confidence_score", "location", "note"]
    return _csv_response(data, fields, f"violations_{datetime.utcnow().date()}.csv")


@router.get("/reports/alerts")
async def report_alerts():
    data = await database.find_many("alerts", limit=5000)
    fields = ["_id", "alert_type", "message", "timestamp", "severity", "status", "location"]
    return _csv_response(data, fields, f"alerts_{datetime.utcnow().date()}.csv")


@router.get("/reports/summary")
async def report_summary():
    stats = await database.find_many("traffic_stats", limit=5000)
    incidents = await database.find_many("incidents", limit=5000)
    violations = await database.find_many("violations", limit=5000)
    alerts = await database.find_many("alerts", limit=5000)

    rows = [
        {"category": "Traffic Stats", "count": len(stats),
         "detail": f"Avg vehicles: {round(sum(s.get('vehicle_count',0) for s in stats)/max(len(stats),1),1)}"},
        {"category": "Incidents", "count": len(incidents),
         "detail": f"Active: {len([i for i in incidents if i.get('status')=='Active'])}"},
        {"category": "Violations", "count": len(violations),
         "detail": f"Pending: {len([v for v in violations if v.get('status')=='Pending'])}"},
        {"category": "Alerts", "count": len(alerts),
         "detail": f"Active: {len([a for a in alerts if a.get('status')=='Active'])}"},
    ]
    return _csv_response(rows, ["category", "count", "detail"],
                         f"summary_{datetime.utcnow().date()}.csv")


@router.get("/reports")
async def list_reports():
    return [
        {"name": "Vehicle Detections", "endpoint": "/api/reports/detections", "format": "CSV"},
        {"name": "Incidents Report",   "endpoint": "/api/reports/incidents",   "format": "CSV"},
        {"name": "Violations Report",  "endpoint": "/api/reports/violations",  "format": "CSV"},
        {"name": "Alerts Report",      "endpoint": "/api/reports/alerts",      "format": "CSV"},
        {"name": "Summary Report",     "endpoint": "/api/reports/summary",     "format": "CSV"},
    ]
