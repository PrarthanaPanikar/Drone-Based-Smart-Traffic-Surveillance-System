import React, { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Check, X } from 'lucide-react'
import Card from '../components/Card'
import Badge from '../components/Badge'
import { getAlerts, updateAlert, deleteAlert } from '../services/api'
import { useSurveillanceStore } from '../store/useSurveillanceStore'

export default function AlertsPage() {
  const [alerts, setAlerts] = useState([])
  const [filter, setFilter] = useState({ severity: '', status: '' })
  const [loading, setLoading] = useState(true)
  const session = useSurveillanceStore()
  const isLive  = session.status === 'processing' || session.status === 'paused'

  const fetchData = async () => {
    try {
      const res = await getAlerts(filter)
      setAlerts(res.data)
    } catch (err) {
      console.error(err)
      toast.error('Failed to load alerts')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [filter])

  // Auto-refresh every 5s while AI session is active
  useEffect(() => {
    if (!isLive) return
    const t = setInterval(fetchData, 5000)
    return () => clearInterval(t)
  }, [isLive, filter])

  const handleStatusChange = async (id, status) => {
    try {
      await updateAlert(id, { status })
      toast.success('Alert status updated')
      fetchData()
    } catch (err) {
      toast.error('Update failed')
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this alert?')) return
    try {
      await deleteAlert(id)
      toast.success('Alert deleted')
      fetchData()
    } catch (err) {
      toast.error('Delete failed')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Alerts</h1>

      {isLive && (
        <div style={{ padding: '8px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, fontSize: 12, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700 }}>● AI SURVEILLANCE LIVE</span>
          <span style={{ color: 'var(--text-muted)' }}>
            Auto-refreshing · {session.alerts.length} alerts in session · {session.activeVehicles} vehicles
          </span>
        </div>
      )}

      <Card title="Filters">
        <div className="flex flex-wrap gap-3">
          <select
            value={filter.severity}
            onChange={(e) => setFilter({ ...filter, severity: e.target.value })}
            style={selectStyle}
          >
            <option value="">All Severities</option>
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
          <select
            value={filter.status}
            onChange={(e) => setFilter({ ...filter, status: e.target.value })}
            style={selectStyle}
          >
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Acknowledged">Acknowledged</option>
            <option value="Resolved">Resolved</option>
          </select>
        </div>
      </Card>

      {loading && <div style={{ color: 'var(--text-muted)' }}>Loading...</div>}

      {!loading && alerts.length === 0 && (
        <Card>
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
            No alerts found
          </div>
        </Card>
      )}

      {!loading && alerts.length > 0 && (
        <div className="flex flex-col gap-3">
          {alerts.map((alert) => (
            <Card key={alert._id}>
              <div className="flex items-start justify-between">
                <div style={{ flex: 1 }}>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge label={alert.severity} />
                    <Badge label={alert.status} />
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                    {alert.alert_type}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                    {alert.message}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {alert.location?.name || 'N/A'} • {new Date(alert.timestamp).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {alert.status !== 'Acknowledged' && (
                    <button
                      onClick={() => handleStatusChange(alert._id, 'Acknowledged')}
                      style={btnStyle}
                      title="Acknowledge"
                    >
                      <Check size={14} />
                    </button>
                  )}
                  {alert.status !== 'Resolved' && (
                    <button
                      onClick={() => handleStatusChange(alert._id, 'Resolved')}
                      style={{ ...btnStyle, background: 'var(--success)' }}
                      title="Resolve"
                    >
                      ✓
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(alert._id)}
                    style={{ ...btnStyle, background: 'var(--danger)' }}
                    title="Delete"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

const selectStyle = {
  padding: '6px 10px',
  fontSize: 12,
  borderRadius: 6,
  border: '1px solid var(--border)',
  background: 'var(--bg-secondary)',
  color: 'var(--text-primary)',
}

const btnStyle = {
  padding: '6px 10px',
  fontSize: 12,
  fontWeight: 600,
  borderRadius: 6,
  border: 'none',
  background: 'var(--accent)',
  color: '#fff',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}
