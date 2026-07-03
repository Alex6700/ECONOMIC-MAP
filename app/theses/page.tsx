'use client'

// ─── Beliefs / Worldview (rebuild) ─────────────────────────────────────────────
//
// Replaces the flat thesis-card grid with a Mind/Money/Market board: every
// belief — an authored thesis, a theme the portfolio touches with no stated
// view, or one typed into the composer — gets three verdicts, and rows sort
// by how loudly those verdicts disagree. Click a row to expand its detail
// inline; no side drawer anywhere.

import { useMemo } from 'react'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import WorldviewBoard from '@/components/beliefs/WorldviewBoard'
import BeliefComposer from '@/components/beliefs/BeliefComposer'
import { useMapStore } from '@/lib/store'
import { buildGraph } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { computeWorldviewRows } from '@/lib/engine/worldview'
import { thesisValidationSignals } from '@/lib/data/seed'

export default function BeliefsPage() {
  const {
    confirmedInferredIds, confirmInferredBelief,
    dismissedBeliefIds, dismissBelief, restoreDismissedBeliefs,
    freeformBeliefs, addFreeformBelief,
  } = useMapStore()

  const graph = useMemo(() => buildGraph(), [])
  const metrics = useMemo(() => computeMetrics(graph, thesisValidationSignals), [graph])

  const rows = useMemo(
    () => computeWorldviewRows(graph, metrics, confirmedInferredIds, dismissedBeliefIds, freeformBeliefs),
    [graph, metrics, confirmedInferredIds, dismissedBeliefIds, freeformBeliefs],
  )

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="worldview-body">
        <div className="worldview-intro">
          <span className="worldview-title">Worldview</span>
          <span className="worldview-subtitle">
            Mind — you believe it · Money — you own it · Market — evidence confirms it. Sorted by disagreement.
          </span>
        </div>

        <WorldviewBoard
          rows={rows}
          graph={graph}
          metrics={metrics}
          onAdopt={confirmInferredBelief}
          onTrim={dismissBelief}
          dismissedCount={dismissedBeliefIds.size}
          onRestoreDismissed={restoreDismissedBeliefs}
        />

        <BeliefComposer graph={graph} onAdd={addFreeformBelief} />
      </div>
    </div>
  )
}
