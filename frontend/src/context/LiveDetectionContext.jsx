/**
 * LiveDetectionContext
 *
 * Shares real-time YOLO detection state across ALL tabs while a video /
 * live-stream analysis session is active.
 *
 * The Surveillance page drives this context (writes). Every other tab reads
 * from it to show live stats, refresh lists, etc.
 */
import React, { createContext, useContext, useCallback, useRef, useState } from 'react'

const LiveDetectionContext = createContext(null)

/**
 * Shape of the shared live state:
 * {
 *   isLive:          bool   — true while SSE stream is connected
 *   sessionId:       string | null
 *   vehicleCount:    number
 *   density:         number
 *   congestionLevel: string  ('LOW' | 'MODERATE' | 'HIGH' | 'SEVERE')
 *   vehicleTypes:    { car, bus, truck, motorcycle, bicycle }
 *   frameB64:        string | null  — latest annotated JPEG as base64
 *   frameIdx:        number
 *   totalFrames:     number
 *   progress:        number          — % for file mode; -1 for live
 *   detections:      array           — per-object boxes from YOLO
 *   incident:        object | null   — most recent incident if any
 *   violation:       object | null   — most recent violation if any
 *   lastUpdated:     number          — Date.now() of last SSE push
 * }
 */
const DEFAULT_STATE = {
  isLive: false,
  sessionId: null,
  vehicleCount: 0,
  density: 0,
  congestionLevel: 'LOW',
  vehicleTypes: { car: 0, bus: 0, truck: 0, motorcycle: 0, bicycle: 0 },
  frameB64: null,
  frameIdx: 0,
  totalFrames: 0,
  progress: -1,
  detections: [],
  incident: null,
  violation: null,
  lastUpdated: 0,
}

export function LiveDetectionProvider({ children }) {
  const [liveState, setLiveState] = useState(DEFAULT_STATE)

  // SSE ref so we can close the stream on stop/reset
  const sseRef = useRef(null)

  /** Called by Surveillance when a frame arrives from SSE */
  const pushFrame = useCallback((result) => {
    setLiveState({
      isLive: true,
      sessionId:       result.session_id ?? null,
      vehicleCount:    result.vehicle_count  ?? 0,
      density:         result.density        ?? 0,
      congestionLevel: result.congestion_level ?? 'LOW',
      vehicleTypes:    result.vehicle_types  ?? DEFAULT_STATE.vehicleTypes,
      frameB64:        result.frame_b64      ?? null,
      frameIdx:        result.frame_idx      ?? 0,
      totalFrames:     result.total_frames   ?? 0,
      progress:        result.progress       ?? -1,
      detections:      result.detections     ?? [],
      incident:        result.incident       ?? null,
      violation:       result.violation      ?? null,
      lastUpdated:     Date.now(),
    })
  }, [])

  /** Called by Surveillance when stream ends / is stopped */
  const clearLive = useCallback(() => {
    setLiveState(s => ({ ...s, isLive: false }))
  }, [])

  /** Store the EventSource so external code can close it */
  const setSSE = useCallback((es) => {
    if (sseRef.current) sseRef.current.close()
    sseRef.current = es
  }, [])

  const closeSSE = useCallback(() => {
    if (sseRef.current) { sseRef.current.close(); sseRef.current = null }
  }, [])

  return (
    <LiveDetectionContext.Provider value={{ liveState, pushFrame, clearLive, setSSE, closeSSE }}>
      {children}
    </LiveDetectionContext.Provider>
  )
}

export function useLiveDetection() {
  const ctx = useContext(LiveDetectionContext)
  if (!ctx) throw new Error('useLiveDetection must be used inside <LiveDetectionProvider>')
  return ctx
}
