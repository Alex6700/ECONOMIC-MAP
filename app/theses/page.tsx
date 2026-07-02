'use client'

import { useMemo } from 'react'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import ThesisBoard from '@/components/theses/ThesisBoard'
import EntityDrawer from '@/components/shared/EntityDrawer'
import { useMapStore } from '@/lib/store'
import { buildGraph, getNeighbors } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { theses, thesisValidationSignals } from '@/lib/data/seed'
import type { Thesis } from '@/lib/engine/types'

export default function ThesesPage() {
  const { panelOpen, selectedEntity, selectedNeighbors, setPanelOpen, selectNode } = useMapStore()

  const graph = useMemo(() => buildGraph(), [])
  const metrics = useMemo(() => computeMetrics(graph, thesisValidationSignals), [graph])

  const handleCardClick = (thesis: Thesis) => {
    const entity = graph.nodes.get(thesis.id)
    if (!entity) return
    const neighbors = getNeighbors(graph, thesis.id)
    selectNode(thesis.id, entity, neighbors)
  }

  const handleDrawerNavigate = (nodeId: string) => {
    const entity = graph.nodes.get(nodeId)
    if (!entity) return
    const neighbors = getNeighbors(graph, nodeId)
    selectNode(nodeId, entity, neighbors)
  }

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="theses-body">
        <ThesisBoard
          theses={theses}
          graph={graph}
          metrics={metrics}
          onCardClick={handleCardClick}
        />
      </div>

      {panelOpen && selectedEntity && (
        <EntityDrawer
          entity={selectedEntity}
          neighbors={selectedNeighbors}
          graph={graph}
          metrics={metrics}
          onClose={() => { selectNode(null, null, []); setPanelOpen(false) }}
          onNavigate={handleDrawerNavigate}
        />
      )}
    </div>
  )
}
