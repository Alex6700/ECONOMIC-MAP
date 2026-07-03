'use client'

import { useEffect, useMemo, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import TerritoryBar from '@/components/map/TerritoryBar'
import MapCanvas from '@/components/map/MapCanvas'
import MapLegend from '@/components/map/MapLegend'
import { useMapStore } from '@/lib/store'
import { buildGraph, getNeighbors } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { thesisValidationSignals } from '@/lib/data/seed'

function MapPageInner() {
  const searchParams = useSearchParams()
  const focusId = searchParams.get('focus')

  const { selectNode, setMapZoomLevel, setMapSelectedRegionId, setGraphMetrics } = useMapStore()
  const graph = useMemo(() => buildGraph(), [])

  // Compute + publish metrics once (Map v2's Level 2 theme sizing reads
  // graphMetrics.portfolioWeight from the store, same as Pulse/Beliefs).
  useEffect(() => {
    setGraphMetrics(computeMetrics(graph, thesisValidationSignals))
  }, [graph, setGraphMetrics])

  // ?focus=<nodeId> deep link (from Pulse/Beliefs "Open in Map" buttons):
  // jump straight to Level 3, centered on that node, skipping Levels 1/2.
  useEffect(() => {
    if (!focusId) return
    const entity = graph.nodes.get(focusId)
    if (!entity) return
    const neighbors = getNeighbors(graph, focusId)
    selectNode(focusId, entity, neighbors)
    setMapSelectedRegionId(null)
    setMapZoomLevel(3)
  }, [focusId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="map-v2-body">
        <TerritoryBar />
        <div className="map-v2-canvas-wrap">
          <MapCanvas />
          <MapLegend />
        </div>
      </div>
    </div>
  )
}

export default function MapPage() {
  return (
    <Suspense fallback={
      <div className="app-shell">
        <TopStrip />
        <AppNav />
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
          Loading map…
        </div>
      </div>
    }>
      <MapPageInner />
    </Suspense>
  )
}
