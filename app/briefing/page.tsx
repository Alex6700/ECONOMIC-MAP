'use client'

import { useMemo } from 'react'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import DayNav from '@/components/briefing/DayNav'
import SignalFeed from '@/components/briefing/SignalFeed'
import ImpactSummary from '@/components/briefing/ImpactSummary'
import EntityDrawer from '@/components/shared/EntityDrawer'
import { useMapStore } from '@/lib/store'
import { buildGraph, getNeighbors } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { thesisValidationSignals } from '@/lib/data/seed'
import { getRankedSignalsForDay, getSignalDates } from '@/lib/engine/ranking'

export default function BriefingPage() {
  const { selectedDay, setSelectedDay, panelOpen, selectedEntity, selectedNeighbors, setPanelOpen, selectNode } = useMapStore()

  const graph = useMemo(() => buildGraph(), [])
  const metrics = useMemo(() => computeMetrics(graph, thesisValidationSignals), [graph])
  const dates = useMemo(() => getSignalDates(thesisValidationSignals), [])

  const rankedSignals = useMemo(
    () => getRankedSignalsForDay(selectedDay, thesisValidationSignals, graph, metrics),
    [selectedDay, graph, metrics],
  )

  const signalCountForDay = (d: string) =>
    thesisValidationSignals.filter(s => s.date === d).length

  const handleChipClick = (nodeId: string) => {
    const entity = graph.nodes.get(nodeId)
    if (!entity) return
    const neighbors = getNeighbors(graph, nodeId)
    selectNode(nodeId, entity, neighbors)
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
      <div className="briefing-body">
        <div className="briefing-layout">
          <div className="briefing-feed-col">
            <div className="briefing-feed-inner">
              <DayNav
                dates={dates}
                selectedDay={selectedDay}
                onSelectDay={setSelectedDay}
                signalCountForDay={signalCountForDay}
              />
              <SignalFeed
                rankedSignals={rankedSignals}
                graph={graph}
                metrics={metrics}
                onChipClick={handleChipClick}
              />
            </div>
          </div>
          <ImpactSummary
            rankedSignals={rankedSignals}
            graph={graph}
            metrics={metrics}
          />
        </div>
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
