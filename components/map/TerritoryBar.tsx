'use client'

// Territory reconfiguration control (V2_SPEC.md §4.3). Only meaningful at
// Level 1 — switching mode resets any in-progress drill-down (store's
// setMapTerritoryMode already handles that reset).

import { useMapStore } from '@/lib/store'
import type { TerritoryGroupingKey } from '@/lib/engine/mapLayout'

const MODES: Array<{ key: TerritoryGroupingKey; label: string }> = [
  { key: 'sector', label: 'Sector' },
  { key: 'geography', label: 'Geography' },
  { key: 'themeCluster', label: 'Theme cluster' },
  { key: 'valueChain', label: 'Value chain' },
]

export default function TerritoryBar() {
  const { mapTerritoryMode, setMapTerritoryMode, mapZoomLevel } = useMapStore()

  return (
    <div className="territory-bar">
      {MODES.map(m => (
        <button
          key={m.key}
          className={`territory-btn ${mapTerritoryMode === m.key ? 'active' : ''}`}
          onClick={() => setMapTerritoryMode(m.key)}
        >
          {m.label}
        </button>
      ))}
      {mapZoomLevel > 1 && (
        <span className="territory-bar-hint">applies when you return to the territory view</span>
      )}
    </div>
  )
}
