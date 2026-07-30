import React, { useEffect, useState } from 'react'
import { Menu, Bell, Wifi, WifiOff } from 'lucide-react'
import { useSurveillanceStore } from '../store/useSurveillanceStore'

export default function TopBar({ aiActive, onToggleSidebar }) {
  const [now, setNow] = useState(new Date())
  const [backendOk, setBackendOk] = useState(null)
  const session = useSurveillanceStore()
  const isLive  = session.status === 'processing' || session.status === 'paused'

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const check = () =>
      fetch('/api/').then(r => setBackendOk(r.ok)).catch(() => setBackendOk(false))
    check()
    const t = setInterval(check, 10000)
    return () => clearInterval(t)
  }, [])

  return (
    <header
      className="flex items-center justify-between px-4 shrink-0"
      style={{
        height: 56,
        background: 'var(--bg-secondary)',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleSidebar}
          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
        >
          <Menu size={20} />
        </button>
        <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>
          Drone-Based Smart Traffic Surveillance System
        </span>
      </div>

      <div className="flex items-center gap-4">
        {/* AI Status with live vehicle count */}
        {(aiActive || isLive) && (
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '3px 8px',
            background: 'rgba(34,197,94,0.15)', color: '#22c55e',
            border: '1px solid rgba(34,197,94,0.4)', borderRadius: 20,
            display: 'inline-flex', alignItems: 'center', gap: 6,
          }}>
            ● AI Monitoring: ACTIVE
            {isLive && session.activeVehicles > 0 && (
              <span style={{ color: '#fff', background: '#22c55e', padding: '1px 6px', borderRadius: 10, fontSize: 10 }}>
                {session.activeVehicles} vehicles
              </span>
            )}
            {isLive && session.averageSpeed > 0 && (
              <span style={{ color: '#fff', background: '#3b82f6', padding: '1px 6px', borderRadius: 10, fontSize: 10 }}>
                ~{session.averageSpeed} km/h
              </span>
            )}
          </span>
        )}

        {/* Backend status */}
        <span style={{ fontSize: 12, color: backendOk ? '#22c55e' : backendOk === false ? '#ef4444' : 'var(--text-muted)' }}>
          {backendOk === null ? null : backendOk
            ? <Wifi size={14} />
            : <WifiOff size={14} />
          }
        </span>

        {/* Date/Time */}
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {now.toLocaleDateString()} {now.toLocaleTimeString()}
        </span>

        <Bell size={18} style={{ color: 'var(--text-muted)', cursor: 'pointer' }} />
      </div>
    </header>
  )
}
