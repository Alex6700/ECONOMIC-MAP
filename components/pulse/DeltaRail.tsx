'use client'

// ─── Pulse ranked delta rail (V2_SPEC.md §2.4) ────────────────────────────────
//
// Replaces ImpactSummary. One typed StoryCard per ranked signal in the
// current date range.

import { useState } from 'react'
import type { EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import type { RankedSignal } from '@/lib/engine/ranking'
import { classifyStoryType } from '@/lib/engine/ranking'
import StoryCard from './StoryCard'

interface Props {
  rankedSignals: RankedSignal[]
  graph: EngineGraph
  metrics: GraphMetrics
}

export default function DeltaRail({ rankedSignals, graph, metrics }: Props) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null)

  if (rankedSignals.length === 0) {
    return <div className="delta-rail-empty">No ranked signals for this range yet.</div>
  }

  return (
    <div className="delta-rail">
      <div className="delta-rail-title">Ranked deltas</div>
      {rankedSignals.map((ranked, idx) => {
        const key = `${ranked.signal.thesisId}-${ranked.signal.date}-${idx}`
        const storyType = classifyStoryType(ranked.signal, ranked.score, graph)
        return (
          <StoryCard
            key={key}
            ranked={ranked}
            storyType={storyType}
            graph={graph}
            metrics={metrics}
            isExpanded={expandedKey === key}
            onToggle={() => setExpandedKey(expandedKey === key ? null : key)}
          />
        )
      })}
    </div>
  )
}
