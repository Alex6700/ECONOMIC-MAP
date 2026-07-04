'use client'

import { useEffect, useMemo, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import TerrainTabs from '@/components/terrain/TerrainTabs'
import ThemeClusterView from '@/components/terrain/ThemeClusterView'
import SectorView from '@/components/terrain/SectorView'
import GeographyView from '@/components/terrain/GeographyView'
import ValueChainView from '@/components/terrain/ValueChainView'
import ExploreView from '@/components/terrain/ExploreView'
import { useMapStore } from '@/lib/store'
import { buildGraph } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { thesisValidationSignals } from '@/lib/data/seed'

function MapPageInner() {
  const searchParams = useSearchParams()
  const focusId = searchParams.get('focus')

  const { mapActiveTab, setMapActiveTab, selectNode } = useMapStore()
  const graph = useMemo(() => buildGraph(), [])
  const metrics = useMemo(() => computeMetrics(graph, thesisValidationSignals), [graph])

  // ?focus=<nodeId> deep link: route to the most appropriate tab and select the entity
  useEffect(() => {
    if (!focusId) return
    const entity = graph.nodes.get(focusId)
    if (!entity) return
    // Theme -> ThemeCluster; Holding -> Sector; anything else -> Explore
    if (entity.type === 'theme') setMapActiveTab('themeCluster')
    else if (entity.type === 'holding') setMapActiveTab('sector')
    else setMapActiveTab('explore')
  }, [focusId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="terrain-body">
        <TerrainTabs />
        <div className="terrain-content">
          {mapActiveTab === 'themeCluster' && <ThemeClusterView graph={graph} metrics={metrics} />}
          {mapActiveTab === 'sector'       && <SectorView       graph={graph} metrics={metrics} />}
          {mapActiveTab === 'geography'    && <GeographyView    graph={graph} metrics={metrics} />}
          {mapActiveTab === 'valueChain'   && <ValueChainView   graph={graph} metrics={metrics} />}
          {mapActiveTab === 'explore'      && <ExploreView      graph={graph} metrics={metrics} />}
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
