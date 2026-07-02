'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import type { ThesisValidationSignal } from '@/lib/engine/types'
import type { RankedSignal } from '@/lib/engine/ranking'
import type { EngineGraph } from '@/lib/engine/types'
import { getEvidenceRange } from '@/lib/engine/ranking'
import ChainRail from './ChainRail'

interface Props {
  ranked: RankedSignal
  isExpanded: boolean
  onToggle: () => void
  graph: EngineGraph
  onChipClick: (nodeId: string) => void
}

function buildSoWhat(signal: ThesisValidationSignal, graph: EngineGraph): string {
  const { prev, current } = getEvidenceRange(signal.thesisId)
  const prevPct = Math.round(prev * 100)
  const curPct = Math.round(current * 100)
  const delta = curPct - prevPct
  const deltaStr = delta >= 0 ? `+${delta}pts` : `${delta}pts`

  const holdingParts = signal.affectedHoldings.slice(0, 4).map(ah => {
    const dir = ah.direction === 'up' ? '↑' : ah.direction === 'down' ? '↓' : '→'
    return `${ah.ticker} ${dir}`
  }).join('  ')

  const statusVerb = signal.status === 'validated'
    ? 'Validates'
    : signal.status === 'challenged'
    ? 'Challenges'
    : 'Touches'

  // Get thesis title from graph entity
  const thesisEntity = graph.nodes.get(signal.thesisId)
  const thesisLabel = thesisEntity?.type === 'thesis'
    ? thesisEntity.title
    : signal.thesisId.replace('TH_', '').toLowerCase()

  return `${statusVerb} your ${thesisLabel} thesis — evidence ${prevPct}% → ${curPct}% (${deltaStr}). ${holdingParts}`
}

function buildMiniChain(signal: ThesisValidationSignal): string[] {
  return signal.chain.map(c => {
    if (c.type === 'voice') {
      // short name: first word
      return c.label.split(' ')[0]
    }
    return c.label.length > 20 ? c.label.slice(0, 18) + '…' : c.label
  })
}

function formatFiscal(signal: ThesisValidationSignal): string {
  return `Q${signal.fiscalQuarter} FY${signal.fiscalYear} · ${signal.date.slice(5).replace('-', '/')}`
}

// Get source voice details from chain
function getSourceVoice(signal: ThesisValidationSignal, graph: EngineGraph) {
  const voiceStep = signal.chain.find(c => c.type === 'voice')
  if (!voiceStep) return null
  const entity = graph.nodes.get(voiceStep.node)
  if (!entity || entity.type !== 'voice') return null
  return entity
}

// Get last chain step's node for "Open in Map" deep link
function getLastChainNodeId(signal: ThesisValidationSignal): string {
  return signal.chain[signal.chain.length - 1].node
}

export default function SignalCard({ ranked, isExpanded, onToggle, graph, onChipClick }: Props) {
  const { signal, score } = ranked

  const soWhat = useMemo(() => buildSoWhat(signal, graph), [signal, graph])
  const miniChain = useMemo(() => buildMiniChain(signal), [signal])
  const sourceVoice = useMemo(() => getSourceVoice(signal, graph), [signal, graph])
  const lastNodeId = getLastChainNodeId(signal)

  // Get thesis direction from graph
  const thesisEntity = graph.nodes.get(signal.thesisId)
  const thesisDirection = thesisEntity?.type === 'thesis' ? thesisEntity.direction : 'long'

  return (
    <div className={`signal-card${isExpanded ? ' expanded' : ''}`}>
      {/* ── Header (always visible) ── */}
      <div className="signal-card-header" onClick={onToggle}>
        <div className="signal-card-top-row">
          <span className={`signal-status-pill ${signal.status}`}>
            {signal.status}
          </span>
          <span className={`signal-direction-pill ${thesisDirection}`}>
            {thesisDirection}
          </span>
          {score.farConnection && (
            <span className="signal-far-badge">
              ⚡ FAR CONNECTION · {score.hops} hops · {score.sectorsCrossed} sectors
            </span>
          )}
          <span className="signal-date-label">
            {formatFiscal(signal)}
          </span>
        </div>

        <div className="signal-headline">{signal.headline}</div>

        <div className="signal-sowhat">
          <strong>So what:</strong> {soWhat}
        </div>

        <div className="signal-minichain">
          {miniChain.map((label, i) => (
            <span key={i}>
              {i > 0 && <span className="signal-minichain-sep"> → </span>}
              <span>{label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* ── Expanded body ── */}
      {isExpanded && (
        <div className="signal-card-body">
          <ChainRail signal={signal} graph={graph} onChipClick={onChipClick} />

          <p className="signal-summary-text">{signal.summary}</p>

          <div className="signal-card-footer">
            <span className="signal-source-label">
              {sourceVoice
                ? `earnings call · ${sourceVoice.speaker}, ${sourceVoice.company}, Q${sourceVoice.fiscalQuarter} FY${sourceVoice.fiscalYear}`
                : `Q${signal.fiscalQuarter} FY${signal.fiscalYear} earnings`
              }
            </span>
            <Link
              href={`/map?focus=${lastNodeId}`}
              className="signal-open-map-btn"
            >
              Open in Map →
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
