"""Map data route — drone zones, congestion markers, incidents."""
from fastapi import APIRouter
from database import db as database

router = APIRouter()

# Default monitoring zones/cameras
DEMO_ZONES = [
    {"id": "zone-1", "name": "Connaught Place", "lat": 28.6139, "lng": 77.2090, "type": "camera"},
    {"id": "zone-2", "name": "ITO Intersection", "lat": 28.6304, "lng": 77.2177, "type": "camera"},
    {"id": "zone-3", "name": "Noida Expressway", "lat": 28.5355, "lng": 77.3910, "type": "drone"},
    {"id": "zone-4", "name": "Gurugram Toll",    "lat": 28.4595, "lng": 77.0266, "type": "drone"},
    {"id": "zone-5", "name": "Rohini Sector 18", "lat": 28.7041, "lng": 77.1025, "type": "camera"},
]


@router.get("/map/zones")
async def get_zones():
    # Attach latest traffic stats to zones
    stats = await database.find_many("traffic_stats", limit=50)
    zones = []
    for z in DEMO_ZONES:
        # Find latest stat for this zone
        matching = [s for s in stats if s.get("location", {}).get("name") == z["name"]]
        latest = matching[0] if matching else None
        zones.append({
            **z,
            "vehicle_count": latest["vehicle_count"] if latest else 0,
            "congestion_level": latest["congestion_level"] if latest else "LOW",
            "density": latest["density"] if latest else 0,
            "timestamp": latest["timestamp"] if latest else "",
        })
    return zones


@router.get("/map/markers")
async def get_markers():
    incidents = await database.find_many("incidents", limit=50)
    violations = await database.find_many("violations", limit=50)
    stats = await database.find_many("traffic_stats", limit=20)

    markers = []

    # Congestion markers
    for s in stats[:10]:
        loc = s.get("location", {})
        if loc.get("lat"):
            markers.append({
                "type": "congestion",
                "lat": loc["lat"],
                "lng": loc["lng"],
                "label": loc.get("name", "Zone"),
                "congestion_level": s.get("congestion_level", "LOW"),
                "vehicle_count": s.get("vehicle_count", 0),
                "timestamp": s.get("timestamp", ""),
            })

    # Incident markers
    for inc in incidents[:20]:
        loc = inc.get("location", {})
        if loc.get("lat"):
            markers.append({
                "type": "incident",
                "lat": loc["lat"],
                "lng": loc["lng"],
                "label": inc.get("incident_type", "Incident"),
                "severity": inc.get("severity", "MEDIUM"),
                "status": inc.get("status", "Active"),
                "timestamp": inc.get("timestamp", ""),
                "vehicle_count": inc.get("vehicle_count", 0),
            })

    # Violation markers
    for v in violations[:20]:
        loc = v.get("location", {})
        if loc.get("lat"):
            markers.append({
                "type": "violation",
                "lat": loc["lat"],
                "lng": loc["lng"],
                "label": v.get("violation_type", "Violation"),
                "vehicle_type": v.get("vehicle_type", ""),
                "timestamp": v.get("timestamp", ""),
            })

    return markers
