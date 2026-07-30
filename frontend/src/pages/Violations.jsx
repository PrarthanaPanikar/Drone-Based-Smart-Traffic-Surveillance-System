import React, { useEffect, useState, useRef } from 'react'
import toast from 'react-hot-toast'
import Card from '../components/Card'
import Badge from '../components/Badge'
import { getViolations, updateViolation } from '../services/api'
import { useLiveDetection } from '../context/LiveDetectionContext'

export default function Violations() {
  const [violations, setViolations] = useState([])
  const [filter, setFilter] = useState({ status: '', type: '' })
  const [loading, setLoading] = useState(true)
  const { liveState } = useLiveDetection()
  const prevViolationRef = useRef(null)

  const fetchData = async () => {
    try {
      const res = await getViolations(filter)
      setViolations(res.data)
    } catch (err) {
      console.error(err)
      toast.error('Failed to load violations')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [filter])

  // Auto-refresh every 3s while live detection is active
  useEffect(() => {
    if (!liveState.isLive) return
    const t = setInterval(fetchData, 3000)
    return () => clearInterval(t)
  }, [liveState.isLive, filter])

  // Toast notification when a new violation is detected live
  useEffect(() => {
    if (liveState.violation && liveState.violation !== prevViolationRef.current) {
      prevViolationRef.current = liveState.violation
      toast(`🚦 Violation: ${liveState.violation.violation_type}`, { duration: 5000, icon: '⚠️' })
      fetchData()
    }
  }, [liveState.violation])

  const handleStatusChange = async (id, status) => {
    try {
      await updateViolation(id, { status })
      toast.success('Status updated')
      fetchData()
    } catch (err) {
      toast.error('Update failed')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Traffic Violations</h1>

      {liveState.isLive && (
        <div style={{ padding: '8px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, fontSize: 12, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700 }}>● LIVE</span>
          <span style={{ color: 'var(--text-muted)' }}>Auto-refreshing — live detection active</span>
          {liveState.violation && (
            <span style={{ marginLeft: 'auto', color: '#f59e0b' }}>Latest: {liveState.violation.violation_type}</span>
          )}
        </div>
      )}

      <Card title="Filters">
        <div className="flex flex-wrap gap-3">
          <select
            value={filter.status}
            onChange={(e) => setFilter({ ...filter, status: e.target.value })}
            style={selectStyle}
          >
            <option value="">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Confirmed">Confirmed</option>
            <option value="Dismissed">Dismissed</option>
          </select>
          <input
            type="text"
            placeholder="Search by type..."
            value={filter.type}
            onChange={(e) => setFilter({ ...filter, type: e.target.value })}
            style={inputStyle}
          />
        </div>
      </Card>

      {loading && <div style={{ color: 'var(--text-muted)' }}>Loading...</div>}

      {!loading && violations.length === 0 && (
        <Card>
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
            No violations found
          </div>
        </Card>
      )}

      {!loading && violations.length > 0 && (
        <Card>
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Violation Type</th>
                  <th style={thStyle}>Location</th>
                  <th style={thStyle}>Time</th>
                  <th style={thStyle}>Vehicle</th>
                  <th style={thStyle}>Vehicle ID</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Confidence</th>
                </tr>
              </thead>
              <tbody>
                {violations.map((v) => (
                  <tr key={v._id} style={trStyle}>
                    <td style={tdStyle}>{v.violation_type}</td>
                    <td style={tdStyle}>{v.location?.name || 'N/A'}</td>
                    <td style={tdStyle}>{new Date(v.timestamp).toLocaleString()}</td>
                    <td style={tdStyle}>{v.vehicle_type}</td>
                    <td style={tdStyle}>#{v.vehicle_id}</td>
                    <td style={tdStyle}>
                      <select
                        value={v.status}
                        onChange={(e) => handleStatusChange(v._id, e.target.value)}
                        style={{ ...selectStyle, padding: 4, fontSize: 11 }}
                      >
                        <option value="Pending">Pending</option>
                        <option value="Confirmed">Confirmed</option>
                        <option value="Dismissed">Dismissed</option>
                      </select>
                    </td>
                    <td style={tdStyle}>{(v.confidence_score * 100).toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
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

const inputStyle = {
  padding: '6px 10px',
  fontSize: 12,
  borderRadius: 6,
  border: '1px solid var(--border)',
  background: 'var(--bg-secondary)',
  color: 'var(--text-primary)',
  minWidth: 180,
}

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 12,
}

const thStyle = {
  textAlign: 'left',
  padding: 10,
  borderBottom: '1px solid var(--border)',
  fontWeight: 600,
  color: 'var(--text-muted)',
  textTransform: 'uppercase',
  fontSize: 11,
}

const tdStyle = {
  padding: 10,
  borderBottom: '1px solid var(--border)',
  color: 'var(--text-primary)',
}

const trStyle = {
  transition: 'background 0.15s',
}
