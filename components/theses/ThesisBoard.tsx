'use client'

import type { Thesis, EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import ThesisCard from './ThesisCard'

interface Props {
  theses: Thesis[]
  graph: EngineGraph
  metrics: GraphMetrics
  /** Registers each card's root element so the page can scrollIntoView() it (onboarding banner's Edit action, §3.1). */
  onCardRef?: (thesisId: string, el: HTMLDivElement | null) => void
}

export default function ThesisBoard({ theses, graph, metrics, onCardRef }: Props) {
  return (
    <div className="theses-grid">
      {theses.map(th => (
        <ThesisCard
          key={th.id}
          thesis={th}
          graph={graph}
          metrics={metrics}
          innerRef={onCardRef ? (el) => onCardRef(th.id, el) : undefined}
        />
      ))}
    </div>
  )
}
