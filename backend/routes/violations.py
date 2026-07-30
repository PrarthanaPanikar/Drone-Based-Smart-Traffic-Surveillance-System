"""Violations routes."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from database import db as database

router = APIRouter()


class ViolationUpdate(BaseModel):
    status: Optional[str] = None


@router.get("/violations")
async def list_violations(status: Optional[str] = None,
                          violation_type: Optional[str] = None):
    violations = await database.find_many("violations", limit=200)
    if status:
        violations = [v for v in violations if v.get("status") == status]
    if violation_type:
        violations = [v for v in violations if violation_type.lower() in v.get("violation_type", "").lower()]
    return violations


@router.patch("/violations/{violation_id}")
async def update_violation(violation_id: str, body: ViolationUpdate):
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    updated = await database.update_one("violations", violation_id, update)
    if not updated:
        raise HTTPException(404, "Violation not found")
    return updated
