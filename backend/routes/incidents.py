"""Incidents CRUD routes."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
import uuid

from database import db as database

router = APIRouter()


class IncidentUpdate(BaseModel):
    status: Optional[str] = None
    severity: Optional[str] = None
    notes: Optional[str] = None


class IncidentCreate(BaseModel):
    incident_type: str
    severity: str
    location: dict
    vehicle_count: int = 0
    description: str = ""


@router.get("/incidents")
async def list_incidents(severity: Optional[str] = None,
                         status: Optional[str] = None,
                         incident_type: Optional[str] = None):
    incidents = await database.find_many("incidents", limit=200)
    if severity:
        incidents = [i for i in incidents if i.get("severity") == severity]
    if status:
        incidents = [i for i in incidents if i.get("status") == status]
    if incident_type:
        incidents = [i for i in incidents if incident_type.lower() in i.get("incident_type", "").lower()]
    return incidents


@router.post("/incidents")
async def create_incident(body: IncidentCreate):
    doc = {
        "_id": str(uuid.uuid4()),
        "incident_type": body.incident_type,
        "severity": body.severity,
        "location": body.location,
        "vehicle_count": body.vehicle_count,
        "description": body.description or "Manually created incident",
        "timestamp": datetime.utcnow().isoformat(),
        "status": "Active",
        "confidence_score": 1.0,
    }
    await database.insert_one("incidents", doc)
    return doc


@router.patch("/incidents/{incident_id}")
async def update_incident(incident_id: str, body: IncidentUpdate):
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    if not update:
        raise HTTPException(400, "No update fields provided")
    updated = await database.update_one("incidents", incident_id, update)
    if not updated:
        raise HTTPException(404, "Incident not found")
    return updated


@router.delete("/incidents/{incident_id}")
async def delete_incident(incident_id: str):
    ok = await database.delete_one("incidents", incident_id)
    if not ok:
        raise HTTPException(404, "Incident not found")
    return {"message": "Deleted"}
