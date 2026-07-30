import React from 'react'

export default function Card({ title, children, className = '', style = {} }) {
  return (
    <div
      className={className}
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: 10,
        padding: '14px 16px',
        ...style,
      }}
    >
      {title && (
        <h3 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
          {title}
        </h3>
      )}
      {children}
    </div>
  )
}
