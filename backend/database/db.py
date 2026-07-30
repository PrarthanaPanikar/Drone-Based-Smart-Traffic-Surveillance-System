"""
Database layer — MongoDB via Motor (async) with in-memory fallback.
If MONGODB_URI is not set or connection fails, all operations use the
in-memory store so the prototype runs without a live database.
"""
import os
import uuid
import random
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any

from dotenv import load_dotenv

load_dotenv()

MONGO_URI: Optional[str] = os.getenv("MONGODB_URI", "")
_client = None
_db = None
_use_mongo = False

# ── In-memory fallback store ──────────────────────────────────────────────────
_store: Dict[str, List[Dict]] = {
    "detections": [],
    "traffic_stats": [],
    "incidents": [],
    "violations": [],
    "alerts": [],
    "video_sessions": [],
}

# ── Seed demo data ────────────────────────────────────────────────────────────
def _seed_demo():
    now = datetime.utcnow()
    vehicle_types = ["car", "bus", "truck", "motorcycle", "bicycle"]
    locations = [
        {"lat": 28.6139, "lng": 77.2090, "name": "Connaught Place"},
        {"lat": 28.6304, "lng": 77.2177, "name": "ITO Intersection"},
        {"lat": 28.5355, "lng": 77.3910, "name": "Noida Expressway"},
        {"lat": 28.4595, "lng": 77.0266, "name": "Gurugram Toll"},
        {"lat": 28.7041, "lng": 77.1025, "name": "Rohini Sector 18"},
    ]

    # Traffic stats (last 24 h)
    for i in range(48):
        ts = now - timedelta(hours=i * 0.5)
        count = random.randint(5, 55)
        level = "LOW" if count <= 10 else "MODERATE" if count <= 25 else "HIGH" if count <= 40 else "SEVERE"
        _store["traffic_stats"].append({
            "_id": str(uuid.uuid4()),
            "timestamp": ts.isoformat(),
            "vehicle_count": count,
            "density": round(count / 60 * 100, 1),
            "congestion_level": level,
            "location": random.choice(locations),
        })

    # Incidents
    inc_types = ["Possible Accident", "Road Blockage", "Vehicle Breakdown", "Multi-Vehicle Cluster"]
    severities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    statuses = ["Active", "Investigating", "Resolved"]
    for i in range(12):
        ts = now - timedelta(hours=random.randint(0, 48))
        loc = random.choice(locations)
        sev = random.choice(severities)
        _store["incidents"].append({
            "_id": str(uuid.uuid4()),
            "incident_type": random.choice(inc_types),
            "timestamp": ts.isoformat(),
            "location": loc,
            "severity": sev,
            "status": random.choice(statuses),
            "vehicle_count": random.randint(2, 8),
            "confidence_score": round(random.uniform(0.55, 0.95), 2),
            "description": "Heuristic detection - prototype demo event",
        })

    # Violations
    viol_types = ["Wrong-way Driving", "Illegal Parking", "Lane Violation", "Restricted Zone Entry", "Red-light Violation"]
    veh_ids = list(range(1, 30))
    for i in range(15):
        ts = now - timedelta(hours=random.randint(0, 24))
        loc = random.choice(locations)
        _store["violations"].append({
            "_id": str(uuid.uuid4()),
            "violation_type": random.choice(viol_types),
            "timestamp": ts.isoformat(),
            "location": loc,
            "vehicle_type": random.choice(vehicle_types),
            "vehicle_id": random.choice(veh_ids),
            "status": random.choice(["Pending", "Confirmed", "Dismissed"]),
            "confidence_score": round(random.uniform(0.6, 0.9), 2),
            "note": "Simulated/heuristic — prototype demo",
        })

    # Alerts
    alert_types = ["Severe Congestion", "Possible Accident", "Traffic Violation", "System Notice"]
    for i in range(10):
        ts = now - timedelta(hours=random.randint(0, 12))
        loc = random.choice(locations)
        sev = random.choice(severities)
        _store["alerts"].append({
            "_id": str(uuid.uuid4()),
            "alert_type": random.choice(alert_types),
            "message": f"Demo alert #{i+1}: {random.choice(alert_types)} detected at {loc['name']}",
            "timestamp": ts.isoformat(),
            "location": loc,
            "severity": sev,
            "status": random.choice(["Active", "Acknowledged", "Resolved"]),
        })

_seed_demo()

# ── MongoDB init ──────────────────────────────────────────────────────────────
async def init_db():
    global _client, _db, _use_mongo
    if not MONGO_URI:
        print("[WARNING] MONGODB_URI not set - using in-memory demo data")
        return
    try:
        from motor.motor_asyncio import AsyncIOMotorClient
        _client = AsyncIOMotorClient(MONGO_URI, serverSelectionTimeoutMS=4000)
        await _client.server_info()
        _db = _client["drone_traffic"]
        _use_mongo = True
        print("[OK] Connected to MongoDB Atlas")
    except Exception as exc:
        print(f"[WARNING] MongoDB unavailable ({exc}) - using in-memory demo data")
        _use_mongo = False


async def close_db():
    if _client:
        _client.close()


# ── Generic CRUD helpers ──────────────────────────────────────────────────────
async def insert_one(collection: str, doc: Dict) -> Dict:
    doc.setdefault("_id", str(uuid.uuid4()))
    if _use_mongo:
        await _db[collection].insert_one(doc)
    else:
        _store[collection].append(doc)
    return doc


async def find_many(collection: str, query: Dict = None, limit: int = 500) -> List[Dict]:
    if _use_mongo:
        cursor = _db[collection].find(query or {}, {"_id": 0}).sort("timestamp", -1).limit(limit)
        return await cursor.to_list(length=limit)
    data = _store.get(collection, [])
    if query:
        def _match(doc):
            for k, v in query.items():
                if doc.get(k) != v:
                    return False
            return True
        data = [d for d in data if _match(d)]
    return list(reversed(data[-limit:]))


async def update_one(collection: str, doc_id: str, update: Dict) -> Optional[Dict]:
    if _use_mongo:
        await _db[collection].update_one({"_id": doc_id}, {"$set": update})
        doc = await _db[collection].find_one({"_id": doc_id}, {"_id": 0})
        return doc
    for doc in _store[collection]:
        if doc.get("_id") == doc_id:
            doc.update(update)
            return doc
    return None


async def delete_one(collection: str, doc_id: str) -> bool:
    if _use_mongo:
        result = await _db[collection].delete_one({"_id": doc_id})
        return result.deleted_count > 0
    col = _store.get(collection, [])
    for i, doc in enumerate(col):
        if doc.get("_id") == doc_id:
            col.pop(i)
            return True
    return False


def get_store() -> Dict[str, List]:
    """Expose in-memory store for dashboard aggregation."""
    return _store
