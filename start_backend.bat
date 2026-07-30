@echo off
echo Starting Drone Traffic Surveillance Backend...
cd /d "%~dp0backend"
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
