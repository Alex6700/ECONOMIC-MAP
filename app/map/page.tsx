'use client'

import { useEffect, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import MapWrapper from '@/components/MapWrapper'
import SoWhatPanel from '@/components/SoWhatPanel'
import HoldingsStrip from '@/components/HoldingsStrip'
import { useMapStore } from '@/lib/store'
import { buildGraph, getConnectedSubgraph, getNeighbors } from '@/lib/engine/graph'

function MapPageInner() {
  const searchParams = useSearchParams()
  const focusId = searchParams.get('focus')

  const { setSignalFocusActive, focusNode, selectNode, setHighlightedNodes } = useMapStore()
  const graph = useMemo(() => buildGraph(), [])

  // On mount: disable signal focus, handle ?focus= deep link
  useEffect(() => {
    setSignalFocusActive(false)

    if (focusId) {
      const entity = graph.nodes.get(focusId)
      if (entity) {
        const connected = getConnectedSubgraph(graph, focusId, 'all', 3)
        const neighbors = getNeighbors(graph, focusId)
        setHighlightedNodes(connected)
        selectNode(focusId, entity, neighbors)
        focusNode(focusId)
      }
    }
  }, [focusId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="map-page-shell">
        <div className="map-page-area">
          <div className="map-canvas-area">
            <MapWrapper />
            <HoldingsStrip />
          </div>
          <SoWhatPanel />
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
