import React, { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import Card from '../components/Card'
import { getReports } from '../services/api'

export default function Reports() {
  const [reports, setReports] = useState([])

  useEffect(() => {
    getReports().then((res) => setReports(res.data)).catch(console.error)
  }, [])

  const handleDownload = (endpoint) => {
    window.open(endpoint, '_blank')
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Reports</h1>

      <Card title="Available Reports">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r, i) => (
            <div
              key={i}
              style={{
                padding: 14,
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                {r.name}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Format: {r.format}
              </div>
              <button
                onClick={() => handleDownload(r.endpoint)}
                style={{
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: 'none',
                  background: 'var(--accent)',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  justifyContent: 'center',
                }}
              >
                <Download size={14} />
                Download
              </button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
