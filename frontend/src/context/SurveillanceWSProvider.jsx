/**
 * SurveillanceWebSocketProvider
 *
 * ONE persistent WebSocket connection for the entire application.
 * Lives above the Router — navigation never destroys it.
 *
 * Message types handled:
 *   session_state   → full snapshot
 *   traffic_update  → per-inference-frame lightweight update
 *   tick            → between-inference position update
 *   heartbeat       → keep-alive
 *   done            → session finished
 *   error           → session error
 */
import React, {
  createContext, useContext, useEffect, useRef, useCallback, useState,
} from 'react'
import { useSurveillanceStore } from '../store/useSurveillanceStore'

const SurveillanceWSContext = createContext(null)

const WS_BASE = (() => {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${window.location.host}`
})()

export function SurveillanceWSProvider({ children }) {
  const wsRef       = useRef(null)
  const sessionRef  = useRef(null)   // currently subscribed session id
  const retryTimer  = useRef(null)
  const [connected, setConnected] = useState(false)

  const applySnapshot = useSurveillanceStore(s => s.applySnapshot)
  const applyUpdate   = useSurveillanceStore(s => s.applyUpdate)
  const applyTick     = useSurveillanceStore(s => s.applyTick)
  const setStatus     = useSurveillanceStore(s => s.setStatus)
  const appendAnalytics = useSurveillanceStore(s => s.appendAnalytics)

  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.onclose = null  // prevent retry on intentional close
      wsRef.current.close()
      wsRef.current = null
    }
    setConnected(false)
  }, [])

  const connect = useCallback((sessionId) => {
    if (wsRef.current && sessionRef.current === sessionId) return  // already connected
    disconnect()

    sessionRef.current = sessionId
    const url = `${WS_BASE}/ws/surveillance/${sessionId}`
    const ws  = new WebSocket(url)
    wsRef.current = ws

    ws.onopen = () => {
      setConnected(true)
      clearTimeout(retryTimer.current)
    }

    ws.onmessage = (evt) => {
      let msg
      try { msg = JSON.parse(evt.data) } catch { return }

      switch (msg.type) {
        case 'session_state':
          applySnapshot(msg)
          break
        case 'traffic_update':
          applyUpdate(msg)
          // append to analytics series (throttled — every ~2s worth of data)
          if (msg.frames_processed % 3 === 0) {
            appendAnalytics({
              video_time:    msg.video_time,
              vehicle_count: msg.active_vehicles,
              average_speed: msg.average_speed,
              density:       msg.density,
              congestion_level: msg.congestion,
              cars:          msg.cars,
              trucks:        msg.trucks,
              buses:         msg.buses,
              motorcycles:   msg.motorcycles,
            })
          }
          break
        case 'tick':
        case 'heartbeat':
          applyTick(msg)
          break
        case 'done':
          setStatus(msg.status || 'completed')
          setConnected(false)
          break
        case 'error':
          setStatus('error')
          setConnected(false)
          break
        default:
          break
      }
    }

    ws.onerror = () => setConnected(false)

    ws.onclose = (evt) => {
      setConnected(false)
      // Reconnect unless closed intentionally (code 1000/1001)
      if (![1000, 1001].includes(evt.code) && sessionRef.current === sessionId) {
        retryTimer.current = setTimeout(() => connect(sessionId), 2000)
      }
    }
  }, [disconnect, applySnapshot, applyUpdate, applyTick, setStatus, appendAnalytics])

  // On mount: check if there's an active session and reconnect
  useEffect(() => {
    fetch('/api/surveillance/active')
      .then(r => r.json())
      .then(data => {
        if (data.active && data.session_id) {
          applySnapshot(data)
          connect(data.session_id)
        }
      })
      .catch(() => {})

    return () => {
      disconnect()
      clearTimeout(retryTimer.current)
    }
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SurveillanceWSContext.Provider value={{ connect, disconnect, connected }}>
      {children}
    </SurveillanceWSContext.Provider>
  )
}

export function useSurveillanceWS() {
  return useContext(SurveillanceWSContext)
}
