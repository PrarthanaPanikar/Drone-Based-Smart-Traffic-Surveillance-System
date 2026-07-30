import React, { useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import TopBar from './components/TopBar'
import Dashboard from './pages/Dashboard'
import Surveillance from './pages/Surveillance'
import LiveMap from './pages/LiveMap'
import Incidents from './pages/Incidents'
import Violations from './pages/Violations'
import AlertsPage from './pages/AlertsPage'
import Analytics from './pages/Analytics'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import { LiveDetectionProvider } from './context/LiveDetectionContext'
import { SurveillanceWSProvider } from './context/SurveillanceWSProvider'

export default function App() {
  const [aiActive, setAiActive] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  return (
    /* SurveillanceWSProvider lives OUTSIDE the Router so navigation never
       tears down the WebSocket connection */
    <SurveillanceWSProvider>
      <LiveDetectionProvider>
        <div className="flex h-screen overflow-hidden" style={{ background: 'var(--bg-primary)' }}>
          <Sidebar open={sidebarOpen} />
          <div className="flex flex-col flex-1 overflow-hidden">
            <TopBar
              aiActive={aiActive}
              onToggleSidebar={() => setSidebarOpen(o => !o)}
            />
            <main className="flex-1 overflow-y-auto p-4" style={{ background: 'var(--bg-primary)' }}>
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/surveillance" element={<Surveillance onAiStatusChange={setAiActive} />} />
                <Route path="/map" element={<LiveMap />} />
                <Route path="/incidents" element={<Incidents />} />
                <Route path="/violations" element={<Violations />} />
                <Route path="/alerts" element={<AlertsPage />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/settings" element={<Settings />} />
              </Routes>
            </main>
          </div>
        </div>
      </LiveDetectionProvider>
    </SurveillanceWSProvider>
  )
}
