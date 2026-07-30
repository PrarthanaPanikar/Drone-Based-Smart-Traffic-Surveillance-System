/**
 * useSurveillanceStore
 *
 * Global Zustand store — single source of truth for the active surveillance
 * session.  All sidebar pages consume this store.  Navigation has zero
 * effect on the background AI processing.
 *
 * Shape mirrors the backend SurveillanceSession.to_dict() response.
 */
import { create } from 'zustand'

// ── Default / empty state ─────────────────────────────────────────────────────
const DEFAULT_SESSION = {
  sessionId:           null,
  filename:            '',
  status:              'idle',   // idle|processing|paused|stopped|completed|error
  videoTime:           0,
  sourceFps:           0,
  aiFps:               0,
  inferenceMs:         0,
  device:              'CPU',
  framesProcessed:     0,
  framesSkipped:       0,

  activeVehicles:      0,
  totalUniqueVehicles: 0,
  cars:                0,
  trucks:              0,
  buses:               0,
  motorcycles:         0,
  bicycles:            0,
  averageSpeed:        0,
  density:             0,
  congestion:          'LOW',
  location:            {},

  trackedVehicles:     [],   // [{track_id, class, speed, speed_status, confidence, bbox, visible}]
  detections:          [],   // lightweight per-frame bboxes for canvas overlay

  incidents:           [],
  violations:          [],
  alerts:              [],
  analyticsData:       [],   // time-series snapshots

  // video element reference (set by Surveillance page, consumed by other pages)
  videoUrl:            null,  // URL.createObjectURL of uploaded file
}

// ── Store ─────────────────────────────────────────────────────────────────────
export const useSurveillanceStore = create((set, get) => ({
  ...DEFAULT_SESSION,

  // ── Actions ────────────────────────────────────────────────────────────────

  /** Called after a successful upload: set session ID + video URL */
  initSession: (sessionId, filename, videoUrl) =>
    set({
      ...DEFAULT_SESSION,
      sessionId,
      filename,
      status: 'uploaded',
      videoUrl,
    }),

  /** Apply a full session snapshot (from GET /api/surveillance/active or WS session_state) */
  applySnapshot: (snap) =>
    set({
      sessionId:           snap.session_id           ?? get().sessionId,
      filename:            snap.filename             ?? get().filename,
      status:              snap.status               ?? get().status,
      videoTime:           snap.video_time           ?? 0,
      sourceFps:           snap.source_fps           ?? 0,
      aiFps:               snap.ai_fps               ?? 0,
      inferenceMs:         snap.inference_ms         ?? 0,
      device:              snap.device               ?? 'CPU',
      framesProcessed:     snap.frames_processed     ?? 0,
      framesSkipped:       snap.frames_skipped       ?? 0,
      activeVehicles:      snap.active_vehicles      ?? 0,
      totalUniqueVehicles: snap.total_unique_vehicles ?? 0,
      cars:                snap.cars                 ?? 0,
      trucks:              snap.trucks               ?? 0,
      buses:               snap.buses                ?? 0,
      motorcycles:         snap.motorcycles          ?? 0,
      bicycles:            snap.bicycles             ?? 0,
      averageSpeed:        snap.average_speed        ?? 0,
      density:             snap.density              ?? 0,
      congestion:          snap.congestion           ?? 'LOW',
      location:            snap.location             ?? {},
      trackedVehicles:     snap.tracked_vehicles     ?? [],
      incidents:           snap.incidents            ?? [],
      violations:          snap.violations           ?? [],
      alerts:              snap.alerts               ?? [],
    }),

  /** Apply a lightweight traffic_update WebSocket message */
  applyUpdate: (msg) =>
    set({
      status:              msg.status               ?? get().status,
      videoTime:           msg.video_time           ?? get().videoTime,
      sourceFps:           msg.source_fps           ?? get().sourceFps,
      aiFps:               msg.ai_fps               ?? get().aiFps,
      inferenceMs:         msg.inference_ms         ?? get().inferenceMs,
      device:              msg.device               ?? get().device,
      framesProcessed:     msg.frames_processed     ?? get().framesProcessed,
      framesSkipped:       msg.frames_skipped       ?? get().framesSkipped,
      activeVehicles:      msg.active_vehicles      ?? get().activeVehicles,
      totalUniqueVehicles: msg.total_unique_vehicles ?? get().totalUniqueVehicles,
      cars:                msg.cars                 ?? get().cars,
      trucks:              msg.trucks               ?? get().trucks,
      buses:               msg.buses                ?? get().buses,
      motorcycles:         msg.motorcycles          ?? get().motorcycles,
      bicycles:            msg.bicycles             ?? get().bicycles,
      averageSpeed:        msg.average_speed        ?? get().averageSpeed,
      density:             msg.density              ?? get().density,
      congestion:          msg.congestion           ?? get().congestion,
      trackedVehicles:     msg.tracked_vehicles     ?? get().trackedVehicles,
      detections:          msg.detections           ?? get().detections,
      incidents: msg.incident
        ? [msg.incident, ...get().incidents].slice(0, 50)
        : get().incidents,
      violations: msg.violation
        ? [msg.violation, ...get().violations].slice(0, 50)
        : get().violations,
    }),

  /** Apply a tick (no detections — just video position + counters) */
  applyTick: (msg) =>
    set({
      videoTime:           msg.video_time           ?? get().videoTime,
      activeVehicles:      msg.active_vehicles      ?? get().activeVehicles,
      totalUniqueVehicles: msg.total_unique_vehicles ?? get().totalUniqueVehicles,
      congestion:          msg.congestion           ?? get().congestion,
      density:             msg.density              ?? get().density,
      averageSpeed:        msg.average_speed        ?? get().averageSpeed,
    }),

  setStatus: (status) => set({ status }),

  setVideoUrl: (url) => set({ videoUrl: url }),

  appendAnalytics: (snap) =>
    set((s) => ({
      analyticsData: [...s.analyticsData, snap].slice(-300),
    })),

  reset: () => set({ ...DEFAULT_SESSION }),
}))
