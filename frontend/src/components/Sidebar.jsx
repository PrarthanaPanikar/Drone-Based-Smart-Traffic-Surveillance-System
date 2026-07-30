import React from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard, Camera, Map, AlertTriangle,
  ShieldAlert, Bell, BarChart3, FileText, Settings, Antenna
} from 'lucide-react'

const NAV = [
  { to: '/dashboard',    icon: LayoutDashboard, label: 'Dashboard'      },
  { to: '/surveillance', icon: Camera,          label: 'AI Surveillance' },
  { to: '/map',          icon: Map,             label: 'Live Map'        },
  { to: '/incidents',    icon: AlertTriangle,   label: 'Incidents'       },
  { to: '/violations',   icon: ShieldAlert,     label: 'Violations'      },
  { to: '/alerts',       icon: Bell,            label: 'Alerts'          },
  { to: '/analytics',    icon: BarChart3,       label: 'Analytics'       },
  { to: '/reports',      icon: FileText,        label: 'Reports'         },
  { to: '/settings',     icon: Settings,        label: 'Settings'        },
]

const activeStyle = {
  background: 'rgba(59,130,246,0.15)',
  color: '#3b82f6',
  borderRight: '3px solid #3b82f6',
}

export default function Sidebar({ open }) {
  if (!open) return null
  return (
    <aside
      className="flex flex-col shrink-0"
      style={{
        width: 220,
        background: 'var(--bg-secondary)',
        borderRight: '1px solid var(--border)',
        height: '100vh',
        overflowY: 'auto',
      }}
    >
      {/* Logo */}
      <div className="flex items-center gap-2 px-4 py-4 border-b" style={{ borderColor: 'var(--border)' }}>
        <Antenna size={22} color="#06b6d4" />
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#06b6d4', lineHeight: 1.2 }}>DRONE TRAFFIC</div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.2 }}>SURVEILLANCE SYSTEM</div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex flex-col gap-1 mt-3 px-2 flex-1">
        {NAV.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            style={({ isActive }) => ({
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '9px 12px',
              borderRadius: 6,
              textDecoration: 'none',
              fontSize: 13,
              fontWeight: 500,
              color: 'var(--text-muted)',
              transition: 'all 0.15s',
              ...(isActive ? activeStyle : {}),
            })}
          >
            <Icon size={16} />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="px-4 py-3 border-t" style={{ borderColor: 'var(--border)', fontSize: 10, color: 'var(--text-muted)' }}>
        v1.0.0 · Hackathon Prototype
      </div>
    </aside>
  )
}
