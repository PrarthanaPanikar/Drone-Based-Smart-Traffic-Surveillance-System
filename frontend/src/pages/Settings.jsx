import React, { useState, useEffect } from 'react'
import Card from '../components/Card'
import toast from 'react-hot-toast'
import { getProcessingSettings, updateProcessingSettings } from '../services/api'

// ── Speed preset definitions ──────────────────────────────────────────────────
const PRESETS = [
  {
    id: 'fast',
    label: '⚡ Fast',
    desc: 'Best for 60 fps drone / highway footage. Lower accuracy.',
    values: { process_every_n: 10, jpeg_quality: 45, preview_max_dim: 720, stats_write_every: 10 },
  },
  {
    id: 'balanced',
    label: '⚖ Balanced',
    desc: 'Default — good accuracy at moderate CPU cost.',
    values: { process_every_n: 6, jpeg_quality: 50, preview_max_dim: 960, stats_write_every: 5 },
  },
  {
    id: 'accurate',
    label: '🎯 Accurate',
    desc: 'Best detection quality. Slower on large videos.',
    values: { process_every_n: 3, jpeg_quality: 65, preview_max_dim: 1280, stats_write_every: 3 },
  },
]

export default function Settings() {
  const [form, setForm] = useState({
    process_every_n: 6,
    jpeg_quality: 50,
    preview_max_dim: 960,
    stats_write_every: 5,
  })
  const [loading, setLoading] = useState(false)
  const [saving, setSaving]   = useState(false)

  // Load current settings from the backend on mount
  useEffect(() => {
    setLoading(true)
    getProcessingSettings()
      .then((res) => setForm(res.data))
      .catch(() => {/* backend may not be running — keep defaults */})
      .finally(() => setLoading(false))
  }, [])

  const applyPreset = (preset) => {
    setForm(preset.values)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await updateProcessingSettings(form)
      toast.success('Processing settings saved — applies immediately')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: Number(e.target.value) }))

  // Derive a human-readable effective FPS estimate
  const effectiveFps = (baseFps, n) => Math.round(baseFps / n)

  return (
    <div className="flex flex-col gap-4">
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Settings</h1>

      {/* ── Processing speed card ─────────────────────────────────────────── */}
      <Card title="Processing Speed & Accuracy">
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
          Control how many frames YOLO analyses per second. Higher skip intervals
          mean faster overall processing — essential for fast-moving vehicles and
          long high-fps drone recordings. Changes apply immediately to any active session.
        </div>

        {/* Quick-preset buttons */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
          {PRESETS.map((p) => {
            const active = form.process_every_n === p.values.process_every_n &&
                           form.jpeg_quality     === p.values.jpeg_quality
            return (
              <button
                key={p.id}
                onClick={() => applyPreset(p)}
                style={{
                  padding: '6px 14px', fontSize: 12, fontWeight: 600,
                  borderRadius: 7, border: '1px solid var(--border)',
                  background: active ? 'var(--accent)' : 'var(--bg-secondary)',
                  color: active ? '#fff' : 'var(--text-primary)',
                  cursor: 'pointer',
                }}
                title={p.desc}
              >
                {p.label}
              </button>
            )
          })}
        </div>

        {loading ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading current settings…</div>
        ) : (
          <div className="flex flex-col gap-4">

            {/* ── Frame skip slider ─────────────────────── */}
            <SliderField
              label="Frame Skip Interval"
              hint={`Process 1 in every ${form.process_every_n} decoded frames · effective ≈ ${effectiveFps(60, form.process_every_n)} fps (at 60 fps source)`}
              name="process_every_n"
              value={form.process_every_n}
              min={1} max={20} step={1}
              onChange={set('process_every_n')}
              leftLabel="1 (slowest)"
              rightLabel="20 (fastest)"
              accent={form.process_every_n >= 8 ? '#22c55e' : form.process_every_n >= 4 ? '#f59e0b' : '#ef4444'}
            />

            {/* ── JPEG quality slider ───────────────────── */}
            <SliderField
              label="Preview JPEG Quality"
              hint={`Higher quality = larger frame data sent to browser · current: ${form.jpeg_quality}`}
              name="jpeg_quality"
              value={form.jpeg_quality}
              min={20} max={90} step={5}
              onChange={set('jpeg_quality')}
              leftLabel="20 (fastest)"
              rightLabel="90 (best quality)"
              accent="#3b82f6"
            />

            {/* ── Preview resolution slider ─────────────── */}
            <SliderField
              label="Preview Frame Width (px)"
              hint={`Frames wider than this are downscaled before JPEG encoding · current: ${form.preview_max_dim} px`}
              name="preview_max_dim"
              value={form.preview_max_dim}
              min={320} max={1920} step={160}
              onChange={set('preview_max_dim')}
              leftLabel="320 (fastest)"
              rightLabel="1920 (sharpest)"
              accent="#8b5cf6"
            />

            {/* ── DB write throttle ─────────────────────── */}
            <SliderField
              label="DB Write Throttle"
              hint={`Write traffic stats every ${form.stats_write_every} processed frames — reduces database I/O`}
              name="stats_write_every"
              value={form.stats_write_every}
              min={1} max={30} step={1}
              onChange={set('stats_write_every')}
              leftLabel="1 (every frame)"
              rightLabel="30 (minimal writes)"
              accent="#06b6d4"
            />

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                padding: '9px 16px', fontSize: 13, fontWeight: 700,
                borderRadius: 7, border: 'none',
                background: saving ? '#555' : 'var(--accent)',
                color: '#fff', cursor: saving ? 'not-allowed' : 'pointer',
                marginTop: 4, alignSelf: 'flex-start',
              }}
            >
              {saving ? 'Saving…' : 'Apply Settings'}
            </button>
          </div>
        )}
      </Card>

      {/* ── Congestion thresholds card (original) ─────────────────────────── */}
      <Card title="Congestion Thresholds">
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
          Configure vehicle-count thresholds for congestion classification (prototype placeholder).
        </div>
        <div className="flex flex-col gap-3">
          {[['Low Congestion Threshold', 10], ['Moderate Congestion Threshold', 25], ['High Congestion Threshold', 40]].map(([lbl, def]) => (
            <div key={lbl}>
              <label style={labelStyle}>{lbl}</label>
              <input type="number" defaultValue={def} style={inputStyle} />
            </div>
          ))}
          <button style={saveBtnStyle}>Save Thresholds</button>
        </div>
      </Card>

      {/* ── About ─────────────────────────────────────────────────────────── */}
      <Card title="About">
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          <strong style={{ color: 'var(--text-primary)' }}>Drone-Based Smart Traffic Surveillance System</strong>
          <br />Version: 1.0.0 · Hackathon Prototype<br /><br />
          YOLOv8 vehicle detection · FastAPI backend · React frontend · MongoDB/in-memory · OpenStreetMap.<br /><br />
          Heuristic incident and violation detection are clearly labelled as prototype demonstrations.
        </div>
      </Card>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────
function SliderField({ label, hint, name, value, min, max, step, onChange, leftLabel, rightLabel, accent }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
        <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{label}</label>
        <span style={{ fontSize: 14, fontWeight: 800, color: accent, minWidth: 36, textAlign: 'right' }}>{value}</span>
      </div>
      <input
        type="range"
        name={name}
        min={min} max={max} step={step}
        value={value}
        onChange={onChange}
        style={{ width: '100%', accentColor: accent, cursor: 'pointer' }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
        <span>{leftLabel}</span><span>{rightLabel}</span>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{hint}</div>
    </div>
  )
}

const inputStyle = {
  width: '100%', padding: '8px 10px', fontSize: 13,
  borderRadius: 6, border: '1px solid var(--border)',
  background: 'var(--bg-secondary)', color: 'var(--text-primary)',
}

const labelStyle = {
  display: 'block', fontSize: 12, fontWeight: 600,
  marginBottom: 4, color: 'var(--text-muted)',
}

const saveBtnStyle = {
  padding: '8px 12px', fontSize: 13, fontWeight: 600,
  borderRadius: 6, border: 'none', background: 'var(--accent)',
  color: '#fff', cursor: 'pointer', marginTop: 8,
}
