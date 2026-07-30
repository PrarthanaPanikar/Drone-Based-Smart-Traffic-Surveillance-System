"""
FastAPI application entry point.
"""
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from database.db import init_db, close_db
from routes import dashboard, videos, incidents, violations, alerts, analytics, reports, map_routes
from routes import surveillance


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield
    await close_db()


app = FastAPI(
    title="Drone Traffic Surveillance API",
    version="1.0.0",
    description="AI-powered drone-based smart traffic surveillance system",
    lifespan=lifespan,
)

# ── CORS ──────────────────────────────────────────────────────────────────────
origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routes ────────────────────────────────────────────────────────────────────
PREFIX = "/api"
app.include_router(surveillance.router, prefix=PREFIX)   # new — must be before /videos
app.include_router(dashboard.router, prefix=PREFIX)
app.include_router(videos.router, prefix=PREFIX)
app.include_router(incidents.router, prefix=PREFIX)
app.include_router(violations.router, prefix=PREFIX)
app.include_router(alerts.router, prefix=PREFIX)
app.include_router(analytics.router, prefix=PREFIX)
app.include_router(reports.router, prefix=PREFIX)
app.include_router(map_routes.router, prefix=PREFIX)

# ── Serve uploaded files ──────────────────────────────────────────────────────
uploads_dir = Path("uploads")
uploads_dir.mkdir(exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")


@app.get("/")
async def root():
    return {
        "name": "Drone Traffic Surveillance API",
        "version": "1.0.0",
        "status": "running",
        "docs": "/docs",
    }


@app.get("/health")
async def health():
    return {"status": "healthy"}
