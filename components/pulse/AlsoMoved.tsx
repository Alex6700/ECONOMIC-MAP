'use client'

// ─── Pulse "also moved" list (front-page rebuild, replaces DeltaRail) ─────────
//
// Everything ranked below the Lead, rendered as a compact single-line-until-
// expanded list (StoryCard variant="list") rather than a column of full
// cards — this is what turns "22 cards, no hierarchy" into an actual reading
// order: one lead, then a short ranked list underneath it.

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

export default function AlsoMoved({ rankedSignals, graph, metrics }: Props) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null)

  if (rankedSignals.length === 0) return null

  return (
    <div className="also-moved">
      <div className="pulse-section-title">Also moved</div>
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
            variant="list"
            isExpanded={expandedKey === key}
            onToggle={() => setExpandedKey(expandedKey === key ? null : key)}
          />
        )
      })}
    </div>
  )
}
