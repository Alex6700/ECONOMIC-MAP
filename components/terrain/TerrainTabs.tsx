'use client'

import { useMapStore, type MapActiveTab } from '@/lib/store'

const TABS: { id: MapActiveTab; label: string }[] = [
  { id: 'themeCluster', label: 'Theme cluster' },
  { id: 'sector',       label: 'Sector' },
  { id: 'geography',    label: 'Geography' },
  { id: 'valueChain',   label: 'Value chain' },
  { id: 'explore',      label: 'Explore' },
]

export default function TerrainTabs() {
  const { mapActiveTab, setMapActiveTab } = useMapStore()
  return (
    <div className="terrain-tabs">
      {TABS.map(tab => (
        <button
          key={tab.id}
          type="button"
          className={`terrain-tab${mapActiveTab === tab.id ? ' active' : ''}`}
          onClick={() => setMapActiveTab(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
