import React, { useEffect, useState, useRef } from 'react'
import { Filter, Edit2, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import Card from '../components/Card'
import Badge from '../components/Badge'
import { getIncidents, updateIncident, deleteIncident } from '../services/api'
import { useSurveillanceStore } from '../store/useSurveillanceStore'

export default function Incidents() {
  const [incidents, setIncidents] = useState([])
  const [filter, setFilter] = useState({ severity: '', status: '', type: '' })
  const [loading, setLoading] = useState(true)
  const session   = useSurveillanceStore()
  const isLive    = session.status === 'processing' || session.status === 'paused'
  const prevCount = useRef(0)

  // Session incidents (live) merged with DB incidents
  const sessionIncidents = session.incidents || []

  const fetchData = async () => {
    try {
      const res = await getIncidents(filter)
      setIncidents(res.data)
    } catch (err) {
      console.error(err)
      toast.error('Failed to load incidents')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [filter])

  // Auto-refresh every 5s when AI session is active
  useEffect(() => {
    if (!isLive) return
    const t = setInterval(fetchData, 5000)
    return () => clearInterval(t)
  }, [isLive, filter])

  // Toast on new session incident
  useEffect(() => {
    if (sessionIncidents.length > prevCount.current) {
      const newest = sessionIncidents[0]
      if (newest) toast.error(`⚠ Incident: ${newest.incident_type}`, { duration: 5000 })
      prevCount.current = sessionIncidents.length
      fetchData()
    }
  }, [sessionIncidents.length])

  const handleStatusChange = async (id, status) => {
    try {
      await updateIncident(id, { status })
      toast.success('Status updated')
      fetchData()
    } catch (err) {
      toast.error('Update failed')
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this incident?')) return
    try {
      await deleteIncident(id)
      toast.success('Incident deleted')
      fetchData()
    } catch (err) {
      toast.error('Delete failed')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Incident Management</h1>

      {isLive && (
        <div style={{ padding: '8px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, fontSize: 12, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700 }}>● AI SURVEILLANCE LIVE</span>
          <span style={{ color: 'var(--text-muted)' }}>
            Auto-refreshing · {session.incidents.length} incidents in current session · {session.activeVehicles} vehicles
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
            <option value="Investigating">Investigating</option>
            <option value="Resolved">Resolved</option>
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

      {!loading && incidents.length === 0 && (
        <Card>
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
            No incidents found
          </div>
        </Card>
      )}

      {!loading && incidents.length > 0 && (
        <Card>
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Incident Type</th>
                  <th style={thStyle}>Location</th>
                  <th style={thStyle}>Time</th>
                  <th style={thStyle}>Severity</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Vehicles</th>
                  <th style={thStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((inc) => (
                  <tr key={inc._id} style={trStyle}>
                    <td style={tdStyle}>{inc.incident_type}</td>
                    <td style={tdStyle}>{inc.location?.name || 'N/A'}</td>
                    <td style={tdStyle}>{new Date(inc.timestamp).toLocaleString()}</td>
                    <td style={tdStyle}>
                      <Badge label={inc.severity} size="xs" />
                    </td>
                    <td style={tdStyle}>
                      <select
                        value={inc.status}
                        onChange={(e) => handleStatusChange(inc._id, e.target.value)}
                        style={{ ...selectStyle, padding: 4, fontSize: 11 }}
                      >
                        <option value="Active">Active</option>
                        <option value="Investigating">Investigating</option>
                        <option value="Resolved">Resolved</option>
                      </select>
                    </td>
                    <td style={tdStyle}>{inc.vehicle_count}</td>
                    <td style={tdStyle}>
                      <button
                        onClick={() => handleDelete(inc._id)}
                        style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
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
