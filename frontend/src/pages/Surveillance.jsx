/**
 * Surveillance.jsx  — complete rewrite
 *
 * Architecture:
 *   HTML5 <video>  plays the uploaded file at native speed
 *   <canvas>       overlay draws YOLO bounding boxes from WebSocket data
 *   Backend        runs YOLO+ByteTrack in background, sends lightweight
 *                  detection JSON via WebSocket — NO image transfer
 *
 * The video NEVER waits for YOLO.
 * Navigation never stops the backend worker.
 */
import React, {
  useState, useRef, useEffect, useCallback, useLayoutEffect,
} from 'react'
import {
  Upload, Play, StopCircle, RotateCcw, Activity,
  Radio, Camera, Cpu, Pause,
} from 'lucide-react'
import toast from 'react-hot-toast'
import Badge from '../components/Badge'
import {
  uploadSurveillanceVideo,
  startSurveillanceSession,
  stopSurveillanceSession,
  stopActiveSession,
  startSurveillanceStream,
} from '../services/api'
import { useSurveillanceStore } from '../store/useSurveillanceStore'
import { useSurveillanceWS } from '../context/SurveillanceWSProvider'

// ── Source mode tabs ──────────────────────────────────────────────────────────
const MODES = [
  { id: 'file',   label: 'Upload Video',    icon: Upload, desc: 'MP4, AVI, MOV, MKV — AI inference runs during playback' },
  { id: 'rtsp',   label: 'RTSP / IP Camera',icon: Radio,  desc: 'Live RTSP/HTTP feed from IP camera or drone' },
  { id: 'webcam', label: 'Webcam',          icon: Camera, desc: 'Local webcam connected to the server machine' },
]

const CONG_COLOR = { LOW: '#22c55e', MODERATE: '#f59e0b', HIGH: '#ef4444', SEVERE: '#dc2626' }
const CLASS_COLOR = {
  car: '#22c55e', bus: '#f59e0b', truck: '#ef4444',
  motorcycle: '#8b5cf6', bicycle: '#06b6d4', vehicle: '#94a3b8',
}

// ── Speed label helper ────────────────────────────────────────────────────────
function speedLabel(speed, speedStatus) {
  if (speedStatus === 'estimated' && speed != null) return `~${speed} km/h`
  if (speedStatus === 'relative_px_s' && speed != null) return `${speed} px/s`
  return 'Cal. Req.'
}

export default function Surveillance({ onAiStatusChange }) {
  const [mode, setMode]           = useState('file')
  const [file, setFile]           = useState(null)
  const [rtspUrl, setRtspUrl]     = useState('')
  const [webcamIdx, setWebcamIdx] = useState('0')
  const [uploadPct, setUploadPct] = useState(0)
  const [localStatus, setLocalStatus] = useState('idle')
  // localStatus is for the UI upload/init phase before the WS status takes over

  const fileInputRef = useRef(null)
  const videoRef     = useRef(null)   // <video> element
  const canvasRef    = useRef(null)   // <canvas> overlay

  const store = useSurveillanceStore()
  const { connect, disconnect, connected } = useSurveillanceWS()

  // Derived state
  const isProcessing = store.status === 'processing' || store.status === 'paused'
  const hasSession   = !!store.sessionId
  const showVideo    = hasSession && !!store.videoUrl

  // ── Canvas drawing ────────────────────────────────────────────────────────
  // Draw detection bboxes onto the overlay canvas whenever detections update
  useEffect(() => {
    const canvas = canvasRef.current
    const video  = videoRef.current
    if (!canvas || !video) return

    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const dets = store.detections
    if (!dets || dets.length === 0) return

    // Map from video's natural dimensions to canvas (displayed) dimensions
    const vW = video.videoWidth  || video.clientWidth  || canvas.width
    const vH = video.videoHeight || video.clientHeight || canvas.height
    const scX = canvas.width  / vW
    const scY = canvas.height / vH

    dets.forEach(det => {
      const { x1, y1, x2, y2 } = det.bbox
      const sx1 = x1 * scX, sy1 = y1 * scY
      const sx2 = x2 * scX, sy2 = y2 * scY
      const w   = sx2 - sx1
      const h   = sy2 - sy1

      const cls    = det.class || 'vehicle'
      const tid    = det.track_id
      const color  = CLASS_COLOR[cls] || CLASS_COLOR.vehicle
      const label  = `${cls.toUpperCase()} #${tid} | ${speedLabel(det.speed, det.speed_status)}`

      // Bounding box
      ctx.strokeStyle = color
      ctx.lineWidth   = 2
      ctx.strokeRect(sx1, sy1, w, h)

      // Label background
      ctx.font = 'bold 11px monospace'
      const tw = ctx.measureText(label).width
      ctx.fillStyle = color + 'cc'
      ctx.fillRect(sx1, sy1 - 18, tw + 8, 18)

      // Label text
      ctx.fillStyle = '#fff'
      ctx.fillText(label, sx1 + 4, sy1 - 4)
    })
  }, [store.detections])

  // ── Resize canvas to match video display size ─────────────────────────────
  useLayoutEffect(() => {
    const video  = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) return

    const resize = () => {
      canvas.width  = video.clientWidth
      canvas.height = video.clientHeight
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(video)
    return () => ro.disconnect()
  }, [showVideo])

  // ── Restore session on mount ──────────────────────────────────────────────
  useEffect(() => {
    // If there's an active session but no videoUrl (e.g. after refresh),
    // we can't recover the video element, but stats are recovered via WS.
    if (store.sessionId && store.status === 'processing') {
      onAiStatusChange?.(true)
    }
  }, [])  // eslint-disable-line

  // ── Keep parent aiActive flag in sync ─────────────────────────────────────
  useEffect(() => {
    onAiStatusChange?.(store.status === 'processing')
  }, [store.status])  // eslint-disable-line

  // ── FILE: select ──────────────────────────────────────────────────────────
  const handleFileChange = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f)
    setLocalStatus('idle')
  }

  // ── FILE: upload → start → connect WS ────────────────────────────────────
  const handleUploadAndAnalyse = async () => {
    if (!file) return
    setLocalStatus('uploading')
    setUploadPct(0)

    const formData = new FormData()
    formData.append('file', file)

    let sid
    try {
      const res = await uploadSurveillanceVideo(formData, (e) => {
        setUploadPct(Math.round((e.loaded / e.total) * 100))
      })
      sid = res.data.session_id
      toast.success('Video uploaded — starting AI detection…')
    } catch (err) {
      setLocalStatus('error')
      toast.error('Upload failed: ' + (err.response?.data?.detail || err.message))
      return
    }

    // Create object URL for the HTML5 <video> player
    const videoUrl = URL.createObjectURL(file)
    store.initSession(sid, file.name, videoUrl)
    setLocalStatus('processing')

    try {
      await startSurveillanceSession(sid)
      connect(sid)
      toast.success('AI detection started')
    } catch (err) {
      setLocalStatus('error')
      toast.error('Failed to start analysis: ' + (err.response?.data?.detail || err.message))
    }
  }

  // ── LIVE (RTSP / Webcam) ──────────────────────────────────────────────────
  const handleStartLive = async () => {
    const source = mode === 'webcam' ? webcamIdx : rtspUrl
    if (!source) { toast.error('Enter a source first'); return }

    setLocalStatus('processing')
    try {
      const res = await startSurveillanceStream(
        source,
        mode === 'webcam' ? `Webcam #${source}` : source,
        {}
      )
      const sid = res.data.session_id
      store.initSession(sid, mode === 'webcam' ? `Webcam #${source}` : source, null)
      connect(sid)
      toast.success('Live stream started')
    } catch (err) {
      setLocalStatus('error')
      toast.error('Failed to start: ' + (err.response?.data?.detail || err.message))
    }
  }

  // ── STOP ──────────────────────────────────────────────────────────────────
  const handleStop = async () => {
    try {
      if (store.sessionId) await stopSurveillanceSession(store.sessionId)
      else await stopActiveSession()
    } catch (_) {}
    disconnect()
    store.setStatus('stopped')
    onAiStatusChange?.(false)
    toast('Detection stopped', { icon: '⏹' })
  }

  // ── RESET ─────────────────────────────────────────────────────────────────
  const handleReset = () => {
    try { if (store.sessionId) stopSurveillanceSession(store.sessionId).catch(() => {}) } catch (_) {}
    disconnect()
    store.reset()
    setFile(null)
    setLocalStatus('idle')
    setUploadPct(0)
    onAiStatusChange?.(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
    // revoke previous object URL to free memory
    if (store.videoUrl) URL.revokeObjectURL(store.videoUrl)
  }

  const uiStatus  = store.status !== 'idle' ? store.status : localStatus
  const canStop   = uiStatus === 'processing' || uiStatus === 'paused'
  const canReset  = uiStatus !== 'uploading'

  // ── Format helpers ────────────────────────────────────────────────────────
  const fmtTime = (s) => {
    const m = Math.floor(s / 60)
    const sec = Math.floor(s % 60)
    return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`
  }
  const totalSec = store.sourceFps > 0
    ? (store.status === 'processing' ? (store.framesProcessed + store.framesSkipped) / store.sourceFps : 0)
    : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>AI Video Surveillance</h1>

      {/* ── Mode tabs ─────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 8 }}>
        {MODES.map((m) => {
          const Icon   = m.icon
          const active = mode === m.id
          return (
            <button
              key={m.id}
              onClick={() => { setMode(m.id); if (!isProcessing) handleReset() }}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 14px', fontSize: 12, fontWeight: 600,
                borderRadius: 7, border: '1px solid var(--border)',
                background: active ? 'var(--accent)' : 'var(--bg-secondary)',
                color: active ? '#fff' : 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              <Icon size={13} />{m.label}
            </button>
          )
        })}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: -8 }}>
        {MODES.find(m => m.id === mode)?.desc}
      </div>

      {/* ── Main control card ─────────────────────────────────────────────── */}
      <div style={cardStyle}>

        {/* FILE MODE */}
        {mode === 'file' && (
          <>
            <div
              onClick={() => (uiStatus === 'idle' || uiStatus === 'error') && fileInputRef.current?.click()}
              style={{
                border: `2px dashed ${file ? 'var(--accent)' : 'var(--border)'}`,
                borderRadius: 8, padding: '18px 20px', textAlign: 'center',
                cursor: (uiStatus === 'idle' || uiStatus === 'error') ? 'pointer' : 'default',
                background: file ? 'rgba(59,130,246,0.06)' : 'rgba(59,130,246,0.02)',
                marginBottom: 14,
              }}
            >
              <Upload size={26} color="var(--accent)" style={{ margin: '0 auto 8px', display: 'block' }} />
              <div style={{ fontSize: 13, fontWeight: 600 }}>
                {file ? file.name : 'Click to select a traffic video file'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                .mp4 · .avi · .mov · .mkv — video plays while AI detects in background
              </div>
            </div>
            <input ref={fileInputRef} type="file" accept=".mp4,.avi,.mov,.mkv"
              onChange={handleFileChange} style={{ display: 'none' }} />

            {uiStatus === 'uploading' && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                  <span>Uploading…</span><span>{uploadPct}%</span>
                </div>
                <div style={{ background: 'var(--border)', borderRadius: 4, height: 5 }}>
                  <div style={{ background: 'var(--accent)', width: `${uploadPct}%`, height: 5, borderRadius: 4, transition: 'width 0.3s' }} />
                </div>
              </div>
            )}
          </>
        )}

        {/* RTSP MODE */}
        {mode === 'rtsp' && (
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>Stream URL</label>
            <input type="text" placeholder="rtsp://user:pass@192.168.1.100:554/stream"
              value={rtspUrl} onChange={e => setRtspUrl(e.target.value)} style={inputStyle} />
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
              Supports: rtsp://, http://, https://, drone RTSP feed
            </div>
          </div>
        )}

        {/* WEBCAM MODE */}
        {mode === 'webcam' && (
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>Camera Index</label>
            <input type="number" min="0" max="10" value={webcamIdx}
              onChange={e => setWebcamIdx(e.target.value)} style={{ ...inputStyle, width: 80 }} />
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
              0 = default webcam · 1 = second camera
            </div>
          </div>
        )}

        {/* ── Action buttons ──────────────────────────────────────────────── */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {mode === 'file' ? (
            <button
              onClick={handleUploadAndAnalyse}
              disabled={!file || ['uploading', 'processing', 'paused'].includes(uiStatus)}
              style={btn(!file || ['uploading', 'processing', 'paused'].includes(uiStatus), '#3b82f6')}
            >
              <Upload size={13} />
              {uiStatus === 'uploading' ? `Uploading ${uploadPct}%…` : uiStatus === 'processing' ? 'Detecting…' : 'Upload & Detect'}
            </button>
          ) : (
            <button onClick={handleStartLive} disabled={isProcessing} style={btn(isProcessing, '#3b82f6')}>
              <Play size={13} />{mode === 'webcam' ? 'Start Webcam' : 'Connect & Detect'}
            </button>
          )}
          <button onClick={handleStop}  disabled={!canStop}  style={btn(!canStop,  '#ef4444')}><StopCircle size={13} /> Stop</button>
          <button onClick={handleReset} disabled={!canReset} style={btn(!canReset, '#f59e0b')}><RotateCcw  size={13} /> Reset</button>
        </div>

        {/* ── Status row ──────────────────────────────────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, marginBottom: 8, flexWrap: 'wrap' }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS_DOT[uiStatus] || '#888', display: 'inline-block', flexShrink: 0 }} />
          <span style={{ color: 'var(--text-muted)' }}>Status:</span>
          <span style={{ color: STATUS_DOT[uiStatus], fontWeight: 700, textTransform: 'uppercase' }}>{uiStatus}</span>
          {connected && <span style={{ fontSize: 10, fontWeight: 700, color: '#fff', background: '#22c55e', padding: '1px 8px', borderRadius: 20 }}>● WS LIVE</span>}
          {store.filename && <span style={{ color: 'var(--text-muted)', marginLeft: 4 }}>{store.filename}</span>}
        </div>

        {/* ── Real-time detection stats (shown while processing) ───────────── */}
        {isProcessing && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 16 }}>
            <StatChip label="Active Vehicles"   value={store.activeVehicles}      color="#3b82f6" />
            <StatChip label="Total Unique"       value={store.totalUniqueVehicles}  color="#06b6d4" />
            <StatChip label="Avg Speed"          value={store.averageSpeed > 0 ? `~${store.averageSpeed} km/h` : 'N/A'} color="#22c55e" />
            <StatChip label="Congestion"         value={<Badge label={store.congestion} />} color={CONG_COLOR[store.congestion]} />
            <StatChip label="Cars"               value={store.cars}       color="#22c55e" />
            <StatChip label="Trucks"             value={store.trucks}     color="#ef4444" />
            <StatChip label="Buses"              value={store.buses}      color="#f59e0b" />
            <StatChip label="Motorcycles"        value={store.motorcycles} color="#8b5cf6" />
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          LIVE AI VIDEO DETECTION — HTML5 <video> + <canvas> overlay
          ══════════════════════════════════════════════════════════════════ */}
      {hasSession && (
        <div style={cardStyle}>
          {/* Section header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Cpu size={14} color="var(--accent)" />
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Live AI Video Detection
            </span>
            {isProcessing && (
              <span style={{ marginLeft: 'auto', fontSize: 10, color: '#22c55e', fontWeight: 700 }}>
                ● AI ACTIVE
              </span>
            )}
            {!store.videoUrl && (
              <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
                Stats-only mode (video not available after refresh)
              </span>
            )}
          </div>

          {/* Video + canvas container */}
          {store.videoUrl ? (
            <div style={{
              position: 'relative', background: '#000', borderRadius: 8,
              overflow: 'hidden', lineHeight: 0,
            }}>
              {/* HTML5 video — plays at natural speed */}
              <video
                ref={videoRef}
                src={store.videoUrl}
                autoPlay
                loop
                muted
                playsInline
                controls
                style={{ width: '100%', maxHeight: 520, display: 'block' }}
              />

              {/* Canvas detection overlay — sits on top of video */}
              <canvas
                ref={canvasRef}
                style={{
                  position: 'absolute', top: 0, left: 0,
                  width: '100%', height: '100%',
                  pointerEvents: 'none',
                }}
              />

              {/* Corner badges */}
              <div style={cornerBadge('top', 'right', CONG_COLOR[store.congestion] || '#888')}>
                {store.congestion}
              </div>
              <div style={cornerBadge('bottom', 'left', '#0f172a')}>
                {store.activeVehicles} vehicles · {store.density}% density
              </div>
              <div style={cornerBadge('bottom', 'right', '#0f172a')}>
                AI {store.device} · {store.aiFps} fps
              </div>
            </div>
          ) : (
            /* No video URL (e.g. webcam mode, or after page refresh) — show stats only */
            <div style={{
              background: '#0a0f1a', borderRadius: 8, height: 220,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexDirection: 'column', gap: 10,
            }}>
              <Activity size={40} style={{ opacity: 0.3 }} />
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                {isProcessing
                  ? `AI processing · ${store.activeVehicles} vehicles detected`
                  : 'No video feed available'}
              </div>
              {isProcessing && (
                <div style={{ fontSize: 11, color: '#22c55e' }}>
                  ● Detection running in background
                </div>
              )}
            </div>
          )}

          {/* Video time progress bar */}
          {isProcessing && store.sourceFps > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                <span>▶ {fmtTime(store.videoTime)}</span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {store.sourceFps > 0 && `Src ${Math.round(store.sourceFps)} fps · AI ${store.aiFps} fps`}
                </span>
              </div>
            </div>
          )}

          {/* Incident/violation alerts */}
          {(store.incidents.length > 0 || store.violations.length > 0) && (
            <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {store.incidents[0] && (
                <div style={alertBox('#ef4444')}>
                  <span style={{ fontWeight: 700 }}>⚠ Latest Incident:</span> {store.incidents[0].incident_type}
                </div>
              )}
              {store.violations[0] && (
                <div style={alertBox('#f59e0b')}>
                  <span style={{ fontWeight: 700 }}>🚦 Latest Violation:</span> {store.violations[0].violation_type}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          LIVE TRACKED VEHICLES TABLE
          ══════════════════════════════════════════════════════════════════ */}
      {hasSession && store.trackedVehicles.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }}>
            Live Tracked Vehicles
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: 'var(--text-muted)' }}>
                  {['ID', 'Type', 'Speed', 'Confidence', 'Visible'].map(h => (
                    <th key={h} style={{ textAlign: 'left', padding: '5px 8px', borderBottom: '1px solid var(--border)', fontWeight: 600, textTransform: 'uppercase', fontSize: 10 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {store.trackedVehicles
                  .sort((a, b) => (b.visible ? 1 : 0) - (a.visible ? 1 : 0))
                  .slice(0, 20)
                  .map(v => (
                    <tr key={v.track_id} style={{ borderBottom: '1px solid rgba(42,58,92,0.4)', opacity: v.visible ? 1 : 0.45 }}>
                      <td style={{ padding: '5px 8px', fontWeight: 700, color: CLASS_COLOR[v.class] || '#94a3b8' }}>#{v.track_id}</td>
                      <td style={{ padding: '5px 8px', textTransform: 'capitalize' }}>{v.class}</td>
                      <td style={{ padding: '5px 8px', color: '#22c55e', fontWeight: 600 }}>
                        {speedLabel(v.speed, v.speed_status)}
                      </td>
                      <td style={{ padding: '5px 8px', color: 'var(--text-muted)' }}>{Math.round((v.confidence || 0) * 100)}%</td>
                      <td style={{ padding: '5px 8px' }}>
                        {v.visible ? <span style={{ color: '#22c55e' }}>●</span> : <span style={{ color: '#666' }}>○</span>}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {store.trackedVehicles.length > 20 && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right', marginTop: 6 }}>
              Showing 20 of {store.trackedVehicles.length} tracked vehicles
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          AI PERFORMANCE
          ══════════════════════════════════════════════════════════════════ */}
      {hasSession && (
        <div style={cardStyle}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }}>
            AI Performance
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <PerfRow label="SOURCE FPS"   value={store.sourceFps > 0 ? `${Math.round(store.sourceFps)}` : '—'} />
            <PerfRow label="AI FPS"       value={store.aiFps > 0 ? store.aiFps : '—'} highlight />
            <PerfRow label="INFERENCE"    value={store.inferenceMs > 0 ? `${store.inferenceMs} ms` : '—'} />
            <PerfRow label="DEVICE"       value={store.device}  highlight={store.device === 'CUDA'} />
            <PerfRow label="PROCESSED"    value={store.framesProcessed} />
            <PerfRow label="SKIPPED"      value={store.framesSkipped} />
          </div>
        </div>
      )}

      {/* Empty state */}
      {!hasSession && (
        <div style={{ textAlign: 'center', color: '#444', padding: '40px 0', fontSize: 13 }}>
          <Activity size={44} style={{ margin: '0 auto 12px', opacity: 0.15, display: 'block' }} />
          {mode === 'file'
            ? 'Select a video file above — AI detection starts automatically after upload.'
            : 'Enter a stream source above and click Connect & Detect.'}
        </div>
      )}
    </div>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────────
function StatChip({ label, value, color }) {
  return (
    <div style={{
      background: 'var(--bg-secondary)', borderRadius: 6, padding: '7px 10px',
      border: '1px solid var(--border)', textAlign: 'center',
    }}>
      <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 800, color }}>{value}</div>
    </div>
  )
}

function PerfRow({ label, value, highlight }) {
  return (
    <div style={{ background: 'var(--bg-secondary)', borderRadius: 6, padding: '8px 12px', border: '1px solid var(--border)' }}>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2, textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: highlight ? 'var(--accent)' : 'var(--text-primary)' }}>{value}</div>
    </div>
  )
}

// ── Styles ─────────────────────────────────────────────────────────────────────
const cardStyle = {
  background: 'var(--bg-card)',
  border: '1px solid var(--border)',
  borderRadius: 10,
  padding: '16px 18px',
}

const STATUS_DOT = {
  idle: '#888', uploading: '#06b6d4', uploaded: '#06b6d4',
  processing: '#22c55e', paused: '#f59e0b',
  completed: '#22c55e', stopped: '#f59e0b', error: '#ef4444',
}

const inputStyle = {
  width: '100%', padding: '8px 10px', fontSize: 12,
  borderRadius: 6, border: '1px solid var(--border)',
  background: 'var(--bg-secondary)', color: 'var(--text-primary)', outline: 'none',
}

const labelStyle = {
  display: 'block', fontSize: 12, color: 'var(--text-muted)',
  marginBottom: 6, fontWeight: 600,
}

const btn = (disabled, color) => ({
  display: 'inline-flex', alignItems: 'center', gap: 6,
  padding: '7px 14px', fontSize: 12, fontWeight: 600,
  borderRadius: 6, border: 'none',
  background: disabled ? 'var(--border)' : color,
  color: disabled ? 'var(--text-muted)' : '#fff',
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.55 : 1,
})

const cornerBadge = (v, h, bg) => ({
  position: 'absolute', [v]: 10, [h]: 10,
  background: bg, color: '#fff',
  fontSize: 10, fontWeight: 700,
  padding: '2px 8px', borderRadius: 4, zIndex: 10,
})

const alertBox = (color) => ({
  flex: 1, minWidth: 180, padding: '6px 12px',
  background: `${color}18`, border: `1px solid ${color}55`,
  borderRadius: 6, fontSize: 11, color: 'var(--text-primary)',
})
