import React, { useEffect, useState } from 'react'
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import Card from '../components/Card'
import { getAnalytics } from '../services/api'
import { useSurveillanceStore } from '../store/useSurveillanceStore'

const COLORS = ['#3b82f6', '#06b6d4', '#22c55e', '#f59e0b', '#ef4444']

export default function Analytics() {
  const [period, setPeriod] = useState('today')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const session = useSurveillanceStore()
  const isLive = session.status === 'processing' || session.status === 'paused'

  const fetchData = async () => {
    try {
      const res = await getAnalytics(period)
      setData(res.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setLoading(true)
    fetchData()
  }, [period])

  // Auto-refresh every 5s while live session is active
  useEffect(() => {
    if (!isLive) return
    const t = setInterval(fetchData, 8000)
    return () => clearInterval(t)
  }, [isLive, period])

  if (loading) return <div style={{ color: 'var(--text-muted)' }}>Loading analytics...</div>

  const summary = data?.summary || {}
  const hourly = data?.hourly_vehicle_count || []
  const categories = data?.vehicle_category_distribution || {}
  const congestion = data?.congestion_trend || {}
  const incidents = data?.incident_frequency || {}
  const violations = data?.violation_statistics || {}
  const daily = data?.daily_traffic || []

  const catData = Object.entries(categories).map(([k, v]) => ({ name: k, value: v }))
  const conData = Object.entries(congestion).map(([k, v]) => ({ name: k, value: v }))
  const incData = Object.entries(incidents).map(([k, v]) => ({ name: k, value: v }))
  const vioData = Object.entries(violations).map(([k, v]) => ({ name: k, value: v }))

  // Live session analytics time-series (from global store)
  const liveSeriesRaw = session.analyticsData
  const liveSeries = liveSeriesRaw.map(s => ({
    time:  `${Math.floor(s.video_time)}s`,
    count: s.vehicle_count,
    speed: s.average_speed || 0,
    density: s.density || 0,
  }))

  // Live vehicle type distribution from session
  const liveCatData = isLive && (session.cars + session.trucks + session.buses + session.motorcycles) > 0
    ? [
        { name: 'car',        value: session.cars },
        { name: 'truck',      value: session.trucks },
        { name: 'bus',        value: session.buses },
        { name: 'motorcycle', value: session.motorcycles },
        { name: 'bicycle',    value: session.bicycles },
      ].filter(x => x.value > 0)
    : null

  return (
    <div className="flex flex-col gap-4">
      {isLive && (
        <div style={{ padding: '8px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, fontSize: 12, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700 }}>● AI SURVEILLANCE LIVE</span>
          <span style={{ color: 'var(--text-muted)' }}>
            {session.filename} · {session.activeVehicles} vehicles · {session.congestion} · {session.density}% density
            {session.averageSpeed > 0 && <span style={{ marginLeft: 8, color: '#22c55e' }}>~{session.averageSpeed} km/h avg</span>}
          </span>
        </div>
      )}
      <div className="flex items-center justify-between">
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Traffic Analytics</h1>
        <div className="flex gap-2">
          {['today', '7days', '30days'].map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              style={{
                padding: '6px 12px',
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 6,
                border: 'none',
                background: period === p ? 'var(--accent)' : 'var(--bg-secondary)',
                color: period === p ? '#fff' : 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              {p === 'today' ? 'Today' : p === '7days' ? 'Last 7 Days' : 'Last 30 Days'}
            </button>
          ))}
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card title="Total Vehicles">
          <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>
            {summary.total_vehicles?.toLocaleString()}
          </div>
        </Card>
        <Card title="Total Incidents">
          <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>
            {summary.total_incidents}
          </div>
        </Card>
        <Card title="Total Violations">
          <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>
            {summary.total_violations}
          </div>
        </Card>
        <Card title="Avg Vehicle Count">
          <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>
            {summary.avg_vehicle_count}
          </div>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title={isLive && liveSeries.length > 0 ? 'Vehicle Count — Live Session' : 'Hourly Vehicle Count'}>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={isLive && liveSeries.length > 0 ? liveSeries : hourly}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey={isLive && liveSeries.length > 0 ? 'time' : 'hour'} stroke="var(--text-muted)" style={{ fontSize: 11 }} />
              <YAxis stroke="var(--text-muted)" style={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }} />
              <Line type="monotone" dataKey="count" stroke="#3b82f6" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card title={isLive ? 'Vehicle Types — Live Session' : 'Vehicle Category Distribution'}>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={liveCatData || catData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                {(liveCatData || catData).map((_, i) => (
                  <Cell key={`cell-${i}`} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Congestion Trend">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={conData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" stroke="var(--text-muted)" style={{ fontSize: 11 }} />
              <YAxis stroke="var(--text-muted)" style={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }} />
              <Bar dataKey="value" fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Incident Frequency">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={incData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" stroke="var(--text-muted)" style={{ fontSize: 10 }} />
              <YAxis stroke="var(--text-muted)" style={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }} />
              <Bar dataKey="value" fill="#ef4444" />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Violation Statistics">
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={vioData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                {vioData.map((_, i) => (
                  <Cell key={`cell-${i}`} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Daily Traffic Volume">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={daily}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" stroke="var(--text-muted)" style={{ fontSize: 11 }} />
              <YAxis stroke="var(--text-muted)" style={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }} />
              <Line type="monotone" dataKey="count" stroke="#22c55e" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  )
}
