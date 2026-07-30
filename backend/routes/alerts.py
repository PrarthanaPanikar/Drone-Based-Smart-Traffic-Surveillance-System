"""Alerts routes."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
import uuid
from datetime import datetime
from database import db as database

router = APIRouter()


class AlertUpdate(BaseModel):
    status: Optional[str] = None


class AlertCreate(BaseModel):
    alert_type: str
    message: str
    severity: str
    location: Optional[dict] = None


@router.get("/alerts")
async def list_alerts(severity: Optional[str] = None,
                      status: Optional[str] = None):
    alerts = await database.find_many("alerts", limit=200)
    if severity:
        alerts = [a for a in alerts if a.get("severity") == severity]
    if status:
        alerts = [a for a in alerts if a.get("status") == status]
    return alerts


@router.post("/alerts")
async def create_alert(body: AlertCreate):
    doc = {
        "_id": str(uuid.uuid4()),
        "alert_type": body.alert_type,
        "message": body.message,
        "severity": body.severity,
        "location": body.location or {},
        "timestamp": datetime.utcnow().isoformat(),
        "status": "Active",
    }
    await database.insert_one("alerts", doc)
    return doc


@router.patch("/alerts/{alert_id}")
async def update_alert(alert_id: str, body: AlertUpdate):
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    updated = await database.update_one("alerts", alert_id, update)
    if not updated:
        raise HTTPException(404, "Alert not found")
    return updated


@router.delete("/alerts/{alert_id}")
async def delete_alert(alert_id: str):
    ok = await database.delete_one("alerts", alert_id)
    if not ok:
        raise HTTPException(404, "Alert not found")
    return {"message": "Deleted"}
