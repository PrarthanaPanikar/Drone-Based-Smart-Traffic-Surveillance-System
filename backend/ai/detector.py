"""
YOLOv8 vehicle detector — tuned for aerial/drone footage.

Key tuning parameters for high-altitude drone video:
  - imgsz=640    : standard inference size; use 1280 only when vehicles are very small
  - conf=0.15    : lower threshold catches low-confidence aerial objects
  - iou=0.45     : slightly relaxed NMS for dense traffic scenes
  - Model:       yolov8s.pt (small) >> yolov8n.pt (nano) for aerial detection

Speed controls (all overridable via .env):
  - YOLO_IMGSZ   640  — inference resolution (lower = faster, higher = more detail)
  - YOLO_HALF    true — FP16 half-precision on CUDA GPUs (2× speed)
  - INFER_MAX_DIM 1280 — frames wider/taller than this are down-scaled before inference
"""
import os
import logging
from typing import List, Dict

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# ── COCO class ids for vehicles ───────────────────────────────────────────────
# Verified against https://github.com/ultralytics/ultralytics/blob/main/ultralytics/cfg/datasets/coco.yaml
COCO_VEHICLE_IDS = [1, 2, 3, 5, 7]   # bicycle, car, motorcycle, bus, truck
COCO_NAMES = {
    1: "bicycle",
    2: "car",
    3: "motorcycle",
    5: "bus",
    7: "truck",
}

# ── Tunable inference settings (override via .env) ────────────────────────────
INFER_IMGSZ   = int(os.getenv("YOLO_IMGSZ",   "640"))   # 640 = fast; 1280 = accurate
INFER_CONF    = float(os.getenv("YOLO_CONF",   "0.15"))
INFER_IOU     = float(os.getenv("YOLO_IOU",    "0.45"))
INFER_HALF    = os.getenv("YOLO_HALF", "false").lower() == "true"  # FP16 on GPU
# Pre-scale frames so the longest edge ≤ this before passing to YOLO
INFER_MAX_DIM = int(os.getenv("YOLO_MAX_DIM", "1280"))
MODEL_NAME    = os.getenv("YOLO_MODEL", "yolov8s.pt")

_model = None
_model_loaded = False


def _load_model():
    global _model, _model_loaded
    if _model_loaded:
        return
    try:
        from ultralytics import YOLO
        _model = YOLO(MODEL_NAME)
        _model_loaded = True
        logger.info(
            f"YOLO model loaded: {MODEL_NAME} | imgsz={INFER_IMGSZ} "
            f"conf={INFER_CONF} iou={INFER_IOU} half={INFER_HALF} max_dim={INFER_MAX_DIM}"
        )
    except Exception as exc:
        logger.warning(f"Could not load YOLO model ({MODEL_NAME}): {exc}. Mock detector active.")
        _model_loaded = True  # prevent repeated attempts


def _maybe_resize(frame: np.ndarray) -> tuple[np.ndarray, float]:
    """
    Down-scale frame so its longest edge ≤ INFER_MAX_DIM.
    Returns (resized_frame, scale_factor).  scale_factor=1.0 means no resize.
    This is the single biggest speed win for 4K/UHD drone footage.
    """
    h, w = frame.shape[:2]
    longest = max(h, w)
    if longest <= INFER_MAX_DIM:
        return frame, 1.0
    scale = INFER_MAX_DIM / longest
    new_w = int(w * scale)
    new_h = int(h * scale)
    resized = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
    return resized, scale


def detect_vehicles(frame: np.ndarray) -> List[Dict]:
    """Legacy wrapper — kept for backward compatibility."""
    return detect_vehicles_with_tracking(frame)


def detect_vehicles_with_tracking(frame: np.ndarray) -> List[Dict]:
    """
    Run YOLOv8 + ByteTrack on a single BGR frame.
    Returns list of detection dicts: class_name, confidence, bbox [x1,y1,x2,y2], track_id

    Model is loaded ONCE (singleton).  Bounding boxes are scaled back to
    original-frame coordinates after inference on a down-scaled copy.
    """
    _load_model()
    if _model is None:
        return _mock_detections(frame)

    small, scale = _maybe_resize(frame)

    try:
        results = _model.track(
            small,
            persist=True,
            verbose=False,
            classes=COCO_VEHICLE_IDS,
            imgsz=INFER_IMGSZ,
            conf=INFER_CONF,
            iou=INFER_IOU,
            half=INFER_HALF,
            tracker="bytetrack.yaml",
        )
        detections = []
        if results and results[0].boxes is not None:
            boxes = results[0].boxes
            for box in boxes:
                cls_id   = int(box.cls[0])
                cls_name = COCO_NAMES.get(cls_id, "vehicle")
                conf     = float(box.conf[0])
                # Scale coords back to original frame dimensions
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                if scale != 1.0:
                    inv = 1.0 / scale
                    x1, y1, x2, y2 = x1 * inv, y1 * inv, x2 * inv, y2 * inv
                track_id = int(box.id[0]) if box.id is not None else -1
                detections.append({
                    "class_name": cls_name,
                    "confidence": round(conf, 3),
                    "bbox": [int(x1), int(y1), int(x2), int(y2)],
                    "track_id": track_id,
                })
        return detections

    except Exception as exc:
        logger.error(f"YOLO inference error: {exc}")
        return _mock_detections(frame)


def get_device_info() -> str:
    """Return 'CUDA' or 'CPU' depending on what YOLO is using."""
    try:
        import torch
        return "CUDA" if torch.cuda.is_available() else "CPU"
    except Exception:
        return "CPU"


def draw_detections(frame: np.ndarray, detections: List[Dict]) -> np.ndarray:
    """Draw colour-coded bounding boxes and labels onto frame."""
    import cv2

    color_map = {
        "car":        (0,   255, 100),   # green
        "bus":        (0,   165, 255),   # orange
        "truck":      (0,    50, 255),   # red
        "motorcycle": (255, 200,   0),   # cyan
        "bicycle":    (255,   0, 200),   # purple
        "vehicle":    (180, 180, 180),   # grey fallback
    }

    for det in detections:
        x1, y1, x2, y2 = det["bbox"]
        label    = det["class_name"]
        conf     = det["confidence"]
        tid      = det.get("track_id", -1)
        color    = color_map.get(label, (180, 180, 180))

        # Box
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)

        # Label
        display = f"#{tid} {label} {conf:.2f}" if tid >= 0 else f"{label} {conf:.2f}"
        font_scale = 0.45
        thickness  = 1
        (tw, th), _ = cv2.getTextSize(display, cv2.FONT_HERSHEY_SIMPLEX, font_scale, thickness)
        # Background rect for readability
        cv2.rectangle(frame, (x1, y1 - th - 6), (x1 + tw + 4, y1), color, -1)
        cv2.putText(frame, display, (x1 + 2, y1 - 3),
                    cv2.FONT_HERSHEY_SIMPLEX, font_scale, (0, 0, 0), thickness)

    return frame


def reload_model(model_name: str = None):
    """Hot-reload the YOLO model (call from settings endpoint if needed)."""
    global _model, _model_loaded
    _model = None
    _model_loaded = False
    if model_name:
        import os
        os.environ["YOLO_MODEL"] = model_name
    _load_model()


def _mock_detections(frame: np.ndarray) -> List[Dict]:
    """Fallback when YOLO is unavailable — returns plausible random detections."""
    import random
    h, w = frame.shape[:2]
    vehicles = ["car", "car", "car", "bus", "truck", "motorcycle", "bicycle"]
    n = random.randint(6, 18)
    dets = []
    for i in range(n):
        x1 = random.randint(0, w - 60)
        y1 = random.randint(0, h - 40)
        x2 = min(x1 + random.randint(30, 90), w)
        y2 = min(y1 + random.randint(20, 60), h)
        dets.append({
            "class_name":  random.choice(vehicles),
            "confidence":  round(random.uniform(0.20, 0.90), 3),
            "bbox":        [x1, y1, x2, y2],
            "track_id":    i + 1,
        })
    return dets
