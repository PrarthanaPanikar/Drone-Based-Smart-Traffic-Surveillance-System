import React from 'react'

const LEVEL_STYLES = {
  LOW:      { bg: 'rgba(34,197,94,0.15)',   color: '#22c55e', border: 'rgba(34,197,94,0.4)'   },
  MODERATE: { bg: 'rgba(245,158,11,0.15)',  color: '#f59e0b', border: 'rgba(245,158,11,0.4)'  },
  HIGH:     { bg: 'rgba(239,68,68,0.15)',   color: '#ef4444', border: 'rgba(239,68,68,0.4)'   },
  SEVERE:   { bg: 'rgba(239,68,68,0.25)',   color: '#ef4444', border: 'rgba(239,68,68,0.6)'   },
  CRITICAL: { bg: 'rgba(239,68,68,0.3)',    color: '#ff0000', border: 'rgba(239,68,68,0.8)'   },
  MEDIUM:   { bg: 'rgba(245,158,11,0.15)',  color: '#f59e0b', border: 'rgba(245,158,11,0.4)'  },
  Active:   { bg: 'rgba(239,68,68,0.15)',   color: '#ef4444', border: 'rgba(239,68,68,0.4)'   },
  Investigating: { bg: 'rgba(245,158,11,0.15)', color: '#f59e0b', border: 'rgba(245,158,11,0.4)' },
  Resolved: { bg: 'rgba(34,197,94,0.15)',   color: '#22c55e', border: 'rgba(34,197,94,0.4)'   },
  Pending:  { bg: 'rgba(59,130,246,0.15)',  color: '#3b82f6', border: 'rgba(59,130,246,0.4)'  },
  Confirmed:{ bg: 'rgba(239,68,68,0.15)',   color: '#ef4444', border: 'rgba(239,68,68,0.4)'   },
  Dismissed:{ bg: 'rgba(100,100,100,0.15)', color: '#888',    border: 'rgba(100,100,100,0.4)' },
  Acknowledged: { bg: 'rgba(59,130,246,0.15)', color: '#3b82f6', border: 'rgba(59,130,246,0.4)' },
}

export default function Badge({ label, size = 'sm' }) {
  const s = LEVEL_STYLES[label] || { bg: 'rgba(100,100,100,0.15)', color: '#aaa', border: 'rgba(100,100,100,0.4)' }
  const fontSize = size === 'xs' ? 10 : 11
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      fontSize,
      fontWeight: 700,
      padding: size === 'xs' ? '1px 6px' : '2px 8px',
      borderRadius: 20,
      background: s.bg,
      color: s.color,
      border: `1px solid ${s.border}`,
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  )
}
