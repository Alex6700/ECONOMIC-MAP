'use client'

import { useState, useMemo } from 'react'
import type { EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import type { RankedSignal } from '@/lib/engine/ranking'
import SignalCard from './SignalCard'

interface Props {
  rankedSignals: RankedSignal[]
  graph: EngineGraph
  metrics: GraphMetrics
  onChipClick: (nodeId: string) => void
}

export default function SignalFeed({ rankedSignals, graph, metrics, onChipClick }: Props) {
  // Signal #0 starts expanded
  const [expandedIdx, setExpandedIdx] = useState<number | null>(0)

  const toggleCard = (idx: number) => {
    setExpandedIdx(prev => prev === idx ? null : idx)
  }

  if (rankedSignals.length === 0) {
    return (
      <div style={{ padding: '40px 0', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
        No signals for this day.
      </div>
    )
  }

  return (
    <div>
      {rankedSignals.map((ranked, idx) => (
        <SignalCard
          key={`${ranked.signal.thesisId}-${ranked.signal.date}-${idx}`}
          ranked={ranked}
          isExpanded={expandedIdx === idx}
          onToggle={() => toggleCard(idx)}
          graph={graph}
          onChipClick={onChipClick}
        />
      ))}
    </div>
  )
}
