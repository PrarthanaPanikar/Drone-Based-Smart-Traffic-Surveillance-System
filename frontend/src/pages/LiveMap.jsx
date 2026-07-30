import React, { useEffect, useState, useRef } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Circle } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import Card from '../components/Card'
import Badge from '../components/Badge'
import { getMapZones, getMapMarkers } from '../services/api'
import { useLiveDetection } from '../context/LiveDetectionContext'

// Fix default marker icons
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const congestionIcon = (level) => {
  const colors = { LOW: '#22c55e', MODERATE: '#f59e0b', HIGH: '#ef4444', SEVERE: '#dc2626' }
  const color = colors[level] || '#3b82f6'
  return L.divIcon({
    className: '',
    html: `<div style="background:${color};width:20px;height:20px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  })
}

const incidentIcon = L.divIcon({
  className: '',
  html: `<div style="background:#ef4444;width:24px;height:24px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

const violationIcon = L.divIcon({
  className: '',
  html: `<div style="background:#f59e0b;width:18px;height:18px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

export default function LiveMap() {
  const [zones, setZones] = useState([])
  const [markers, setMarkers] = useState([])
  const [loading, setLoading] = useState(true)
  const { liveState } = useLiveDetection()

  const fetchData = async () => {
    try {
      const [zRes, mRes] = await Promise.all([getMapZones(), getMapMarkers()])
      setZones(zRes.data)
      setMarkers(mRes.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
    // Refresh faster during live detection
    const interval = liveState.isLive ? 3000 : 10000
    const t = setInterval(fetchData, interval)
    return () => clearInterval(t)
  }, [liveState.isLive])

  if (loading) return <div style={{ color: 'var(--text-muted)' }}>Loading map...</div>

  const center = zones.length > 0 ? [zones[0].lat, zones[0].lng] : [28.6139, 77.2090]

  return (
    <div className="flex flex-col gap-4">
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Live Traffic Map</h1>

      {liveState.isLive && (
        <div style={{ padding: '8px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, fontSize: 12, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700 }}>● LIVE DETECTION</span>
          <span style={{ color: 'var(--text-muted)' }}>
            {liveState.vehicleCount} vehicles · {liveState.congestionLevel} congestion · Monitoring Zone
          </span>
        </div>
      )}

      <Card>
        <MapContainer
          center={center}
          zoom={12}
          style={{ height: 600, borderRadius: 8 }}
          scrollWheelZoom={true}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors'
          />

          {/* Zones */}
          {zones.map((z) => (
            <Marker key={z.id} position={[z.lat, z.lng]} icon={congestionIcon(z.congestion_level)}>
              <Popup>
                <div style={{ fontSize: 12, color: '#000' }}>
                  <strong>{z.name}</strong>
                  <div>Type: {z.type}</div>
                  <div>Vehicles: {z.vehicle_count}</div>
                  <div>Congestion: <Badge label={z.congestion_level} size="xs" /></div>
                  <div style={{ fontSize: 10, color: '#555' }}>{z.timestamp}</div>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Markers */}
          {markers.map((m, i) => {
            const icon = m.type === 'incident' ? incidentIcon : m.type === 'violation' ? violationIcon : congestionIcon(m.congestion_level)
            return (
              <Marker key={i} position={[m.lat, m.lng]} icon={icon}>
                <Popup>
                  <div style={{ fontSize: 12, color: '#000' }}>
                    <strong>{m.label}</strong>
                    {m.type === 'incident' && (
                      <>
                        <div>Severity: <Badge label={m.severity} size="xs" /></div>
                        <div>Status: <Badge label={m.status} size="xs" /></div>
                        <div>Vehicles: {m.vehicle_count}</div>
                      </>
                    )}
                    {m.type === 'congestion' && (
                      <>
                        <div>Level: <Badge label={m.congestion_level} size="xs" /></div>
                        <div>Vehicles: {m.vehicle_count}</div>
                      </>
                    )}
                    {m.type === 'violation' && (
                      <>
                        <div>Type: {m.label}</div>
                        <div>Vehicle: {m.vehicle_type}</div>
                      </>
                    )}
                    <div style={{ fontSize: 10, color: '#555' }}>{m.timestamp}</div>
                  </div>
                </Popup>
              </Marker>
            )
          })}
        </MapContainer>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card title="Legend">
          <div className="flex flex-col gap-2" style={{ fontSize: 12 }}>
            <div className="flex items-center gap-2">
              <div style={{ width: 16, height: 16, borderRadius: '50%', background: '#22c55e' }} />
              <span>Low Congestion</span>
            </div>
            <div className="flex items-center gap-2">
              <div style={{ width: 16, height: 16, borderRadius: '50%', background: '#f59e0b' }} />
              <span>Moderate Congestion</span>
            </div>
            <div className="flex items-center gap-2">
              <div style={{ width: 16, height: 16, borderRadius: '50%', background: '#ef4444' }} />
              <span>High/Severe Congestion</span>
            </div>
            <div className="flex items-center gap-2">
              <div style={{ width: 20, height: 20, borderRadius: '50%', background: '#ef4444', border: '2px solid #fff' }} />
              <span>Incident</span>
            </div>
            <div className="flex items-center gap-2">
              <div style={{ width: 16, height: 16, borderRadius: '50%', background: '#f59e0b', border: '2px solid #fff' }} />
              <span>Violation</span>
            </div>
          </div>
        </Card>

        <Card title="Active Zones">
          <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>
            {zones.length} monitoring zone(s) active
          </div>
        </Card>

        <Card title="Total Markers">
          <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>
            {markers.length} event(s) on map
          </div>
        </Card>
      </div>
    </div>
  )
}
