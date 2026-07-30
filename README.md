# Drone-Based Smart Traffic Surveillance System

> An AI-powered drone surveillance system for real-time traffic monitoring and intelligent incident detection.
> Built as a hackathon-ready prototype demonstrating the full end-to-end stack.

---

## Problem Statement

Manual traffic monitoring is resource-intensive and often fails to provide timely information about congestion, accidents, and traffic violations. This system demonstrates how AI-powered drone surveillance can automate and improve traffic management.

## Solution

A complete web-based prototype using:
- **YOLOv8** for real vehicle detection on uploaded traffic videos
- **FastAPI** backend with REST APIs
- **React + Tailwind** professional dashboard
- **OpenStreetMap + Leaflet** for live map
- **MongoDB Atlas** with in-memory fallback
- **Demo mode** that works without any external dependencies

---

## Features

| Module | Description |
|---|---|
| Dashboard | KPI cards, charts, real-time stats |
| AI Surveillance | Upload video, YOLOv8 detection, annotated frames |
| Live Map | OpenStreetMap with incident/congestion/violation markers |
| Incidents | Heuristic detection, CRUD management |
| Violations | Simulated violations, status management |
| Alerts | Alert lifecycle (Acknowledge/Resolve/Delete) |
| Analytics | Charts with period filters |
| Reports | CSV download for all data |

---

## Technology Stack

**Frontend:** React 18, Vite, Tailwind CSS, Recharts, Leaflet, React Router, Axios  
**Backend:** Python 3.x, FastAPI, Uvicorn  
**AI/ML:** Ultralytics YOLOv8, OpenCV  
**Database:** MongoDB Atlas (Motor async driver) / In-memory fallback  
**Maps:** OpenStreetMap + Leaflet (no paid API key needed)

---

## Project Structure

```
drone-traffic-surveillance/
├── frontend/
│   ├── src/
│   │   ├── components/    # Sidebar, TopBar, Card, Badge, KpiCard
│   │   ├── pages/         # Dashboard, Surveillance, LiveMap, Incidents...
│   │   └── services/      # api.js (Axios wrapper)
│   └── vite.config.js
│
├── backend/
│   ├── main.py            # FastAPI app
│   ├── routes/            # dashboard, videos, incidents, violations, alerts, analytics, reports, map
│   ├── ai/
│   │   ├── detector.py         # YOLOv8 detection + mock fallback
│   │   ├── traffic_analyzer.py # Density & congestion classification
│   │   ├── incident_detector.py # Heuristic incident detection
│   │   └── violation_detector.py # Simulated violations
│   ├── database/
│   │   └── db.py          # MongoDB + in-memory fallback
│   ├── services/
│   │   └── video_service.py # Video processing pipeline
│   └── requirements.txt
│
└── sample_videos/         # Place test .mp4 videos here
```

---

## Installation

### Prerequisites
- Python 3.9+
- Node.js 18+
- npm

### Backend Setup

```bash
cd drone-traffic-surveillance/backend

# Install Python dependencies
pip install -r requirements.txt

# Copy and configure environment
cp .env.example .env
# Edit .env — MongoDB URI optional, system works without it
```

### Frontend Setup

```bash
cd drone-traffic-surveillance/frontend

# Install dependencies
npm install

# Copy env file
cp .env.example .env
```

---

## Running the Application

### Start Backend

```bash
cd drone-traffic-surveillance/backend
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Backend available at: http://localhost:8000  
API docs: http://localhost:8000/docs

### Start Frontend

```bash
cd drone-traffic-surveillance/frontend
npm run dev
```

Frontend available at: http://localhost:5173

---

## Environment Variables

### Backend `.env`

| Variable | Required | Description |
|---|---|---|
| `MONGODB_URI` | No | MongoDB Atlas connection string. Falls back to in-memory if missing |
| `DEMO_MODE` | No | Set `true` to use demo data |
| `DENSITY_LOW_MAX` | No | Vehicle count threshold for LOW (default: 10) |
| `DENSITY_MODERATE_MAX` | No | Threshold for MODERATE (default: 25) |
| `DENSITY_HIGH_MAX` | No | Threshold for HIGH (default: 40) |
| `PROCESS_EVERY_N` | No | Process 1 frame per N (default: 3, for speed) |

---

## YOLO Setup

YOLOv8 is automatically downloaded on first use via Ultralytics.  
The model `yolov8n.pt` (~6MB) will be cached locally.

If Ultralytics is unavailable, a **mock detector** generates plausible fake detections so the UI still demonstrates all functionality.

```bash
pip install ultralytics
```

---

## MongoDB Setup (Optional)

1. Create a free cluster at https://cloud.mongodb.com
2. Get the connection string
3. Add to `backend/.env`:
   ```
   MONGODB_URI=mongodb+srv://user:password@cluster.mongodb.net/drone_traffic
   ```

If `MONGODB_URI` is not set, the system runs entirely with in-memory demo data.

---

## Demo Workflow (Judge Instructions)

1. **Open** http://localhost:5173
2. **Dashboard** — View KPIs, charts, recent incidents and alerts populated with demo data
3. **AI Surveillance** — Upload an `.mp4` traffic video → Click "Upload" → Click "Start AI Analysis"
4. Watch YOLOv8 annotate each frame (bounding boxes + labels)
5. Vehicle counts and traffic density update in real time
6. **Live Map** — View congestion and incident markers on OpenStreetMap
7. **Incidents** — Filter/manage incidents, change status
8. **Violations** — View simulated violation detections
9. **Alerts** — Acknowledge/Resolve/Delete alerts
10. **Analytics** — Switch between Today / 7 Days / 30 Days
11. **Reports** — Download CSV reports

---

## Features: Real AI vs. Simulated

| Feature | Type | Notes |
|---|---|---|
| Vehicle Detection | **Real AI (YOLOv8)** | Detects car/bus/truck/motorcycle/bicycle |
| Vehicle Tracking | **Real (YOLO tracker)** | ByteTrack-based, unique IDs |
| Vehicle Counting | **Real** | Counted from YOLO detections |
| Traffic Density | **Real calculation** | Based on vehicle count |
| Congestion Level | **Real calculation** | Configurable thresholds |
| Incident Detection | **Heuristic prototype** | Stationary vehicle, cluster overlap, sudden stoppage |
| Violation Detection | **Simulated demo** | Periodic demo violations during processing |
| Alerts | **Auto-generated** | Triggered by incidents/congestion |

---

## Future Improvements

- Real-time drone camera feed via WebRTC/RTSP
- Trained accident detection model (custom dataset)
- Advanced vehicle speed estimation
- License plate OCR
- GPS track overlay on map
- SMS/Email notifications (Twilio/EmailJS)
- Firebase/AWS S3 video storage
- Multi-drone management

---

## Known Limitations

- Incident/violation detection is prototype/heuristic — not a trained classifier
- In-memory data is lost on server restart (use MongoDB for persistence)
- Large videos may be slow without GPU acceleration
- YOLOv8 requires `ultralytics` package (~500MB with dependencies)

---

## License

Hackathon Prototype — for demonstration purposes
