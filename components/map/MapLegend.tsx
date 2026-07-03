'use client'

// Simplified legend (V2_SPEC.md §4.4) — 4 node-type dots only, no separate
// signal-flow section. Edge axis colors (if ever rendered) appear only via
// hover tooltip, not a permanent legend block.

const NODE_TYPES: Array<{ type: string; color: string; label: string }> = [
  { type: 'holding', color: '#f59e0b', label: 'Holding' },
  { type: 'theme', color: '#60a5fa', label: 'Theme' },
  { type: 'thesis', color: '#a78bfa', label: 'Thesis' },
  { type: 'voice', color: '#fb923c', label: 'Voice' },
]

export default function MapLegend() {
  return (
    <div className="map-v2-legend">
      {NODE_TYPES.map(n => (
        <div key={n.type} className="map-v2-legend-item">
          <span className="map-v2-legend-dot" style={{ backgroundColor: n.color }} />
          <span>{n.label}</span>
        </div>
      ))}
    </div>
  )
}
