'use client'

import type { RankedSignal } from '@/lib/engine/ranking'
import type { EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { getEvidenceRange } from '@/lib/engine/ranking'
import { theses } from '@/lib/data/seed'

interface Props {
  rankedSignals: RankedSignal[]
  graph: EngineGraph
  metrics: GraphMetrics
}

interface ThesisRow {
  thesisId: string
  title: string
  status: string
  prevPct: number
  curPct: number
  delta: number
}

interface HoldingChip {
  ticker: string
  direction: 'up' | 'down' | 'watch'
}

export default function ImpactSummary({ rankedSignals, graph, metrics }: Props) {
  // 1. Theses today
  const thesisRows: ThesisRow[] = []
  const seenTheses = new Set<string>()
  for (const { signal } of rankedSignals) {
    if (seenTheses.has(signal.thesisId)) continue
    seenTheses.add(signal.thesisId)
    const entity = graph.nodes.get(signal.thesisId)
    const title = entity?.type === 'thesis' ? entity.title : signal.thesisId
    const { prev, current } = getEvidenceRange(signal.thesisId)
    thesisRows.push({
      thesisId: signal.thesisId,
      title,
      status: signal.status,
      prevPct: Math.round(prev * 100),
      curPct: Math.round(current * 100),
      delta: Math.round((current - prev) * 100),
    })
  }

  // 2. Holdings touched — deduped, with direction from first occurrence
  const holdingMap = new Map<string, HoldingChip>()
  for (const { signal } of rankedSignals) {
    for (const ah of signal.affectedHoldings) {
      if (!holdingMap.has(ah.ticker)) {
        holdingMap.set(ah.ticker, { ticker: ah.ticker, direction: ah.direction })
      }
    }
  }
  const holdingChips = [...holdingMap.values()]

  // 3. Biggest mover — thesis with max |evidenceDelta|
  let biggestMover: ThesisRow | null = null
  for (const row of thesisRows) {
    if (!biggestMover || Math.abs(row.delta) > Math.abs(biggestMover.delta)) {
      biggestMover = row
    }
  }

  // 4. Far connections
  const farSignals = rankedSignals.filter(r => r.score.farConnection)
  const longestChain = farSignals.reduce((best, r) =>
    r.score.hops > (best?.score.hops ?? 0) ? r : best, null as RankedSignal | null
  )

  return (
    <div className="impact-summary-rail">
      {/* Theses today */}
      <div className="impact-block">
        <div className="impact-block-title">Theses today</div>
        {thesisRows.map(row => (
          <div key={row.thesisId} className="impact-thesis-row">
            <span className={`signal-status-pill ${row.status}`} style={{ fontSize: 8, padding: '2px 6px' }}>
              {row.status}
            </span>
            <span className="impact-thesis-title" title={row.title}>{row.title}</span>
            <span
              className="impact-thesis-delta"
              style={{ color: row.delta >= 0 ? '#34d399' : '#f87171' }}
            >
              {row.prevPct}% → {row.curPct}%
            </span>
          </div>
        ))}
      </div>

      <div className="impact-divider" />

      {/* Holdings touched */}
      <div className="impact-block">
        <div className="impact-block-title">Holdings touched</div>
        <div className="impact-holding-chips">
          {holdingChips.map(h => (
            <span key={h.ticker} className={`impact-holding-chip ${h.direction}`}>
              {h.ticker} {h.direction === 'up' ? '↑' : h.direction === 'down' ? '↓' : '→'}
            </span>
          ))}
        </div>
      </div>

      <div className="impact-divider" />

      {/* Biggest mover */}
      <div className="impact-block">
        <div className="impact-block-title">Biggest mover</div>
        {biggestMover ? (
          <p className="impact-mover-text">
            <strong style={{ color: 'var(--text-primary)' }}>{biggestMover.title}</strong> —
            evidence {biggestMover.delta >= 0 ? 'gained' : 'lost'}{' '}
            <span style={{ color: biggestMover.delta >= 0 ? '#34d399' : '#f87171', fontWeight: 700 }}>
              {Math.abs(biggestMover.delta)}pts
            </span>{' '}
            this quarter.
          </p>
        ) : (
          <p className="impact-mover-text" style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
            No movement today.
          </p>
        )}
      </div>

      <div className="impact-divider" />

      {/* Far connections */}
      <div className="impact-block">
        <div className="impact-block-title">Far connections</div>
        <div className="impact-far-count">{farSignals.length}</div>
        {longestChain ? (
          <p className="impact-far-text">
            Farthest: {longestChain.score.hops} hops across {longestChain.score.sectorsCrossed} sectors.{' '}
            <span style={{ color: 'var(--text-muted)' }}>"{longestChain.signal.headline}"</span>
          </p>
        ) : (
          <p className="impact-far-text" style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
            No far connections for this day.
          </p>
        )}
      </div>
    </div>
  )
}
