'use client'

import type { Thesis, EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import ThesisCard from './ThesisCard'

interface Props {
  theses: Thesis[]
  graph: EngineGraph
  metrics: GraphMetrics
  onCardClick: (thesis: Thesis) => void
}

export default function ThesisBoard({ theses, graph, metrics, onCardClick }: Props) {
  return (
    <div className="theses-grid">
      {theses.map(th => (
        <ThesisCard
          key={th.id}
          thesis={th}
          graph={graph}
          metrics={metrics}
          onCardClick={onCardClick}
        />
      ))}
    </div>
  )
}
