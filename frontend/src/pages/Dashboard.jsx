import React, { useEffect, useState, useCallback } from 'react'
import {
  Car, AlertTriangle, Activity, Shield,
  Bell, Users, TrendingUp, Zap
} from 'lucide-react'
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend
} from 'recharts'
import KpiCard from '../components/KpiCard'
import Card from '../components/Card'
import Badge from '../components/Badge'
import { getDashboard } from '../services/api'
import { useSurveillanceStore } from '../store/useSurveillanceStore'

const COLORS = ['#3b82f6', '#06b6d4', '#f59e0b', '#22c55e', '#8b5cf6']
const DEMO_SERIES = Array.from({ length: 24 }, (_, i) => ({
  time: `${String(i).padStart(2, '0')}:00`,
  count: Math.floor(Math.random() * 40) + 5,
  density: Math.floor(Math.random() * 80) + 10,
}))

export default function Dashboard() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const session = useSurveillanceStore()
  const isLive  = session.status === 'processing' || session.status === 'paused'

  const load = useCallback(async () => {
    try {
      const res = await getDashboard()
      setData(res.data)
      setError(null)
    } catch (e) {
      setError('Backend unreachable — showing demo data')
      setData(buildDemoData())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const interval = isLive ? 5000 : 15000
    const t = setInterval(load, interval)
    return () => clearInterval(t)
  }, [load, isLive])

  if (loading) return <Loader />
  const d = data

  // When a live session is active, overlay real session data on top of DB KPIs
  const liveVehicles = isLive ? session.activeVehicles  : d.kpis.active_vehicles
  const liveDensity  = isLive ? session.density         : d.kpis.traffic_density
  const liveCong     = isLive ? session.congestion      : d.kpis.congestion_level
  const liveTotal    = isLive ? session.totalUniqueVehicles : d.kpis.vehicles_detected
  const liveSpeed    = isLive ? session.averageSpeed    : null
  const liveIncidents= isLive ? session.incidents.length : d.kpis.accidents_detected
  const liveViolations=isLive ? session.violations.length: d.kpis.traffic_violations
  const liveAlerts   = isLive ? session.alerts.length  : d.kpis.active_alerts

  const kpis = [
    { label: isLive ? '🔴 Active Vehicles' : 'Active Vehicles',   value: liveVehicles,        icon: Activity, color: isLive ? '#ef4444' : '#06b6d4' },
    { label: 'Total Unique Vehicles', value: liveTotal,            icon: Car,                  color: '#3b82f6' },
    { label: 'Traffic Density',       value: `${liveDensity}%`,   icon: TrendingUp,            color: '#8b5cf6' },
    { label: 'Congestion Level',      value: <Badge label={liveCong} />, icon: Zap,            color: '#f59e0b' },
    { label: isLive ? 'Avg Speed' : 'Incidents', value: isLive ? (liveSpeed > 0 ? `~${liveSpeed} km/h` : 'N/A') : liveIncidents, icon: AlertTriangle, color: '#ef4444' },
    { label: 'Traffic Violations',    value: liveViolations,       icon: Shield,               color: '#f59e0b' },
    { label: 'Active Alerts',         value: liveAlerts,           icon: Bell,                 color: '#ef4444' },
    { label: 'Avg Vehicle Count',     value: isLive ? session.activeVehicles : d.kpis.avg_vehicle_count, icon: Users, color: '#22c55e' },
  ]

  // Use live analytics series if available, else DB time-series
  const liveAnalytics = session.analyticsData
  const series = (isLive && liveAnalytics.length > 0)
    ? liveAnalytics.map(s => ({ time: `${Math.floor(s.video_time)}s`, count: s.vehicle_count, density: s.density }))
    : (d.time_series.length ? d.time_series : DEMO_SERIES)

  // Vehicle type distribution
  const typeData = isLive && (session.cars + session.trucks + session.buses + session.motorcycles) > 0
    ? [
        { name: 'Car',        value: session.cars },
        { name: 'Truck',      value: session.trucks },
        { name: 'Bus',        value: session.buses },
        { name: 'Motorcycle', value: session.motorcycles },
        { name: 'Bicycle',    value: session.bicycles },
      ].filter(x => x.value > 0)
    : [
        { name: 'Car', value: 55 }, { name: 'Motorcycle', value: 20 },
        { name: 'Bus', value: 10 }, { name: 'Truck', value: 10 },
        { name: 'Bicycle', value: 5 },
      ]

  const congData = Object.entries(d.congestion_distribution).map(([k, v]) => ({ name: k, value: v }))
  const incData = Object.entries(d.incident_types).map(([k, v]) => ({ name: k.split('(')[0].trim(), value: v }))

  return (
    <div className="flex flex-col gap-4">
      {isLive && (
        <div style={{ padding: '8px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, fontSize: 12, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700 }}>● AI SURVEILLANCE ACTIVE</span>
          <span style={{ color: 'var(--text-muted)' }}>
            {session.filename} · {session.activeVehicles} vehicles · {session.congestion} · {session.density}% density
            {session.averageSpeed > 0 && <span style={{ marginLeft: 8, color: '#22c55e' }}>~{session.averageSpeed} km/h avg</span>}
          </span>
        </div>
      )}
      {error && (
        <div style={{ padding: '8px 14px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 6, fontSize: 12, color: '#f59e0b' }}>
          ⚠ {error}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {kpis.map(k => <KpiCard key={k.label} {...k} />)}
      </div>

      {/* Charts row 1 */}
      <div className="grid gap-4" style={{ gridTemplateColumns: '2fr 1fr' }}>
        <Card title="Vehicle Count Over Time">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={series}>
              <XAxis dataKey="time" tick={{ fill: '#8899bb', fontSize: 10 }} interval={3} />
              <YAxis tick={{ fill: '#8899bb', fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#1e2d4a', border: '1px solid #2a3a5c', borderRadius: 6, fontSize: 12 }} />
              <Line type="monotone" dataKey="count" stroke="#3b82f6" strokeWidth={2} dot={false} name="Vehicles" />
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Vehicle Type Distribution">
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={typeData} dataKey="value" cx="50%" cy="50%" outerRadius={70} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false} fontSize={10}>
                {typeData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: '#1e2d4a', border: '1px solid #2a3a5c', borderRadius: 6 }} />
            </PieChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Charts row 2 */}
      <div className="grid gap-4" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
        <Card title="Traffic Density Over Time">
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={series.slice(-12)}>
              <XAxis dataKey="time" tick={{ fill: '#8899bb', fontSize: 9 }} />
              <YAxis tick={{ fill: '#8899bb', fontSize: 9 }} />
              <Tooltip contentStyle={{ background: '#1e2d4a', border: '1px solid #2a3a5c', borderRadius: 6, fontSize: 11 }} />
              <Bar dataKey="density" fill="#8b5cf6" name="Density %" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Congestion Statistics">
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={congData} layout="vertical">
              <XAxis type="number" tick={{ fill: '#8899bb', fontSize: 9 }} />
              <YAxis dataKey="name" type="category" tick={{ fill: '#8899bb', fontSize: 9 }} width={60} />
              <Tooltip contentStyle={{ background: '#1e2d4a', border: '1px solid #2a3a5c', borderRadius: 6, fontSize: 11 }} />
              <Bar dataKey="value" fill="#06b6d4" radius={[0, 2, 2, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Incident Statistics">
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={incData.length ? incData : [{ name: 'No incidents', value: 0 }]}>
              <XAxis dataKey="name" tick={{ fill: '#8899bb', fontSize: 8 }} />
              <YAxis tick={{ fill: '#8899bb', fontSize: 9 }} />
              <Tooltip contentStyle={{ background: '#1e2d4a', border: '1px solid #2a3a5c', borderRadius: 6, fontSize: 11 }} />
              <Bar dataKey="value" fill="#ef4444" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Recent tables */}
      <div className="grid gap-4" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <Card title="Recent Incidents">
          <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: 'var(--text-muted)' }}>
                {['Type', 'Severity', 'Status', 'Time'].map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '4px 6px', borderBottom: '1px solid var(--border)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.recent_incidents.length === 0 && (
                <tr><td colSpan={4} style={{ padding: 8, color: 'var(--text-muted)', textAlign: 'center' }}>No incidents</td></tr>
              )}
              {d.recent_incidents.map(inc => (
                <tr key={inc._id} style={{ borderBottom: '1px solid rgba(42,58,92,0.5)' }}>
                  <td style={{ padding: '5px 6px' }}>{inc.incident_type?.split('(')[0]}</td>
                  <td style={{ padding: '5px 6px' }}><Badge label={inc.severity} size="xs" /></td>
                  <td style={{ padding: '5px 6px' }}><Badge label={inc.status} size="xs" /></td>
                  <td style={{ padding: '5px 6px', color: 'var(--text-muted)' }}>{inc.timestamp?.slice(11, 16)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Active Alerts">
          {d.recent_alerts.length === 0 ? (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>No active alerts</p>
          ) : (
            d.recent_alerts.map(a => (
              <div key={a._id} style={{ padding: '8px 10px', marginBottom: 6, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{a.alert_type}</span>
                  <Badge label={a.severity} size="xs" />
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{a.message}</div>
              </div>
            ))
          )}
        </Card>
      </div>
    </div>
  )
}

function Loader() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300, color: 'var(--text-muted)', fontSize: 14 }}>
      Loading dashboard...
    </div>
  )
}

function buildDemoData() {
  return {
    kpis: { vehicles_detected: 347, active_vehicles: 23, traffic_density: 62, congestion_level: 'HIGH', accidents_detected: 2, traffic_violations: 8, active_alerts: 3, avg_vehicle_count: 18.4 },
    time_series: DEMO_SERIES,
    congestion_distribution: { LOW: 14, MODERATE: 20, HIGH: 10, SEVERE: 4 },
    incident_types: { 'Stationary Vehicle': 3, 'Multi-Vehicle Cluster': 2, 'Sudden Stoppage': 1 },
    recent_incidents: [],
    recent_alerts: [],
    system_status: { ai_monitoring: false, db_connected: false },
  }
}
