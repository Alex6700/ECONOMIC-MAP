'use client'

// Bottom-docked evidence strip used by all terrain views (ThemeCluster, Sector,
// ValueChain, Explore). An in-flow element that pushes the canvas above it up —
// never a side drawer, never an overlay. Clicking "Evidence" expands the full
// EvidenceDrilldown inline below the strip.

import { useMemo, useState } from 'react'
import type { EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { buildChorus } from '@/lib/engine/chorus'
import { synthesisText } from '@/lib/data/synthesis'
import { themeConsensusHistory, thesisEvidenceHistory } from '@/lib/data/history'
import Sparkline from '@/components/shared/Sparkline'
import EvidenceDrilldown from '@/components/shared/EvidenceDrilldown'

interface Props {
  entityId: string
  graph: EngineGraph
  metrics: GraphMetrics
  onClose: () => void
}

function firstSentence(text: string): string {
  const m = text.match(/^[^.!?]+[.!?]/)
  return m ? m[0] : text.slice(0, 120)
}

export default function EvidenceStrip({ entityId, graph, metrics, onClose }: Props) {
  const [expanded, setExpanded] = useState(false)

  const entity = graph.nodes.get(entityId)
  const chorus = useMemo(() => buildChorus(entityId, graph), [entityId, graph])
  const synthesis = synthesisText[entityId] ?? ''

  const sparkValues = useMemo(() => {
    const hist = themeConsensusHistory[entityId] ?? thesisEvidenceHistory[entityId] ?? []
    return hist.map(p => p.value)
  }, [entityId])

  const converge = chorus.filter(c => c.stance === 'supports').length
  const dissent = chorus.filter(c => c.stance === 'refutes').length

  const label = entity
    ? (entity.type === 'theme' ? entity.label
      : entity.type === 'holding' ? `${entity.ticker} — ${entity.name}`
      : entity.type === 'thesis' ? entity.title
      : entity.id)
    : entityId

  return (
    <div className="evidence-strip">
      <div className="evidence-strip-bar">
        <div className="evidence-strip-left">
          <span className="evidence-strip-label">{label}</span>
          {sparkValues.length >= 2 && (
            <Sparkline values={sparkValues} width={48} height={16} color="var(--accent-blue)" />
          )}
          <span className="evidence-strip-chorus">
            {chorus.length} voice{chorus.length !== 1 ? 's' : ''}
            {chorus.length > 0 && ` · ${converge} converge${dissent > 0 ? `, ${dissent} dissent` : ''}`}
          </span>
          {synthesis && (
            <span className="evidence-strip-synthesis">{firstSentence(synthesis)}</span>
          )}
        </div>
        <div className="evidence-strip-actions">
          <button
            type="button"
            className={`evidence-strip-btn${expanded ? ' active' : ''}`}
            onClick={() => setExpanded(v => !v)}
          >
            Evidence
          </button>
          <a
            href={`/threads/${entityId}`}
            className="evidence-strip-btn"
          >
            Open in Threads
          </a>
          <button type="button" className="evidence-strip-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
      </div>
      {expanded && (
        <div className="evidence-strip-expand">
          <EvidenceDrilldown entityId={entityId} graph={graph} metrics={metrics} />
        </div>
      )}
    </div>
  )
}
