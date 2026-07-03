'use client'

// ─── Worldview board (Beliefs rebuild) ────────────────────────────────────────
//
// The hero of the page: every belief scored on Mind/Money/Market, sorted so
// disagreement floats to the top and agreement sinks and fades. Clicking a
// row expands BeliefDetail inline beneath it — the only interaction model on
// this page, matching the rest of the app's no-side-drawer rule.

import { useState } from 'react'
import type { EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import type { WorldviewRow as Row } from '@/lib/engine/worldview'
import WorldviewRow from './WorldviewRow'
import BeliefDetail from './BeliefDetail'

interface Props {
  rows: Row[]
  graph: EngineGraph
  metrics: GraphMetrics
  onAdopt: (id: string) => void
  onTrim: (id: string) => void
  dismissedCount: number
  onRestoreDismissed: () => void
}

export default function WorldviewBoard({ rows, graph, metrics, onAdopt, onTrim, dismissedCount, onRestoreDismissed }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null)

  if (rows.length === 0) {
    return (
      <div className="wv-board-empty">
        No beliefs to show yet — connect a portfolio or write one below.
      </div>
    )
  }

  return (
    <div className="wv-board">
      <div className="wv-board-header">
        <span className="wv-header-label wv-header-name">Belief</span>
        <span className="wv-header-label wv-header-col">Mind</span>
        <span className="wv-header-label wv-header-col">Money</span>
        <span className="wv-header-label wv-header-col">Market</span>
        <span className="wv-header-label wv-header-action" />
      </div>

      {rows.map(row => (
        <div key={row.id} className="wv-row-wrap">
          <WorldviewRow
            row={row}
            isExpanded={expandedId === row.id}
            onToggle={() => setExpandedId(expandedId === row.id ? null : row.id)}
          />
          {expandedId === row.id && (
            <BeliefDetail
              row={row}
              graph={graph}
              metrics={metrics}
              onAdopt={() => onAdopt(row.id)}
              onTrim={() => { onTrim(row.id); setExpandedId(null) }}
            />
          )}
        </div>
      ))}

      {dismissedCount > 0 && (
        <button type="button" className="wv-restore-dismissed" onClick={onRestoreDismissed}>
          {dismissedCount} trimmed — show again
        </button>
      )}
    </div>
  )
}
