'use client'

import type { Thesis, Voice, Theme, Instrument, EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import type { NeighborInfo } from '@/lib/engine/graph'
import { getNeighbors } from '@/lib/engine/graph'
import { thesisEvidenceHistory } from '@/lib/data/history'
import EvidenceTrend from './EvidenceTrend'

interface Props {
  thesis: Thesis
  graph: EngineGraph
  metrics: GraphMetrics
  onCardClick: (thesis: Thesis) => void
}

export default function ThesisCard({ thesis, graph, metrics, onCardClick }: Props) {
  const convictionPct = Math.round(thesis.conviction * 100)
  const evidenceScore = metrics.evidenceScore.get(thesis.id) ?? 0
  const evidencePct = Math.round(evidenceScore * 100)
  const convColor = thesis.conviction >= 0.75 ? '#34d399' : thesis.conviction >= 0.55 ? '#fbbf24' : '#f87171'
  const evColor = evidencePct >= 60 ? '#34d399' : evidencePct >= 30 ? '#fbbf24' : '#f87171'

  const gap = convictionPct - evidencePct

  const history = thesisEvidenceHistory[thesis.id] ?? []

  // Get previous evidence to show QoQ delta
  const prevEvidence = history.length >= 2 ? history[history.length - 2].value : evidenceScore
  const evDeltaPct = Math.round((evidenceScore - prevEvidence) * 100)

  // Theme chips
  const neighbors = getNeighbors(graph, thesis.id)
  const themeNeighbors = neighbors.filter(n => n.entity.type === 'theme') as NeighborInfo[]

  // Positions: holdings connected to this thesis's themes
  const holdingSet = new Set<string>()
  for (const tn of themeNeighbors) {
    const themeNbs = getNeighbors(graph, tn.entity.id)
    for (const nb of themeNbs) {
      if (nb.entity.type === 'holding') holdingSet.add(nb.entity.id)
    }
  }
  const positions = [...holdingSet]
    .map(id => graph.nodes.get(id))
    .filter((e): e is Instrument => e?.type === 'holding' && (e as Instrument).inPortfolio)

  // Strongest challenge: bearish voice connected to any theme of this thesis
  let strongestChallenge: Voice | null = null
  let challengeScore = 0
  for (const tn of themeNeighbors) {
    const themeNbs = getNeighbors(graph, tn.entity.id)
    for (const nb of themeNbs) {
      if (nb.entity.type !== 'voice') continue
      const v = nb.entity as Voice
      if (v.direction !== 'bearish') continue
      const score = v.impact * v.confidence
      if (score > challengeScore) {
        challengeScore = score
        strongestChallenge = v
      }
    }
  }

  const handleClick = (e: React.MouseEvent) => {
    // Don't fire on challenge quote area
    if ((e.target as Element).closest('.thesis-challenge-quote')) return
    onCardClick(thesis)
  }

  return (
    <div className="thesis-card" onClick={handleClick}>
      {/* Header */}
      <div className="thesis-card-header">
        <div className="thesis-card-title">{thesis.title}</div>
        <div className="thesis-card-badges">
          <span
            style={{
              fontSize: 9, fontWeight: 800, letterSpacing: '0.1em', padding: '3px 8px',
              borderRadius: 100, border: '1px solid',
              color: thesis.direction === 'long' ? '#34d399' : '#f87171',
              borderColor: thesis.direction === 'long' ? '#34d39944' : '#f8717144',
              background: thesis.direction === 'long' ? '#34d39910' : '#f8717110',
              textTransform: 'uppercase',
            }}
          >
            {thesis.direction}
          </span>
          <span
            style={{
              fontSize: 9, fontWeight: 800, letterSpacing: '0.1em', padding: '3px 8px',
              borderRadius: 100, border: '1px solid',
              color: thesis.status === 'validated' ? '#34d399' : thesis.status === 'challenged' ? '#f87171' : '#94a3b8',
              borderColor: thesis.status === 'validated' ? '#34d39944' : thesis.status === 'challenged' ? '#f8717144' : '#94a3b844',
              background: thesis.status === 'validated' ? '#34d39910' : thesis.status === 'challenged' ? '#f8717110' : '#94a3b810',
              textTransform: 'uppercase',
            }}
          >
            {thesis.status}
          </span>
        </div>
      </div>

      {/* Conviction bar */}
      <div className="thesis-bar-row">
        <span className="thesis-bar-label">Conviction</span>
        <div className="thesis-bar-track">
          <div className="thesis-bar-fill" style={{ width: `${convictionPct}%`, background: convColor }} />
        </div>
        <span className="thesis-bar-value" style={{ color: convColor }}>{convictionPct}%</span>
      </div>

      {/* Evidence bar */}
      <div className="thesis-bar-row">
        <span className="thesis-bar-label">Evidence</span>
        <div className="thesis-bar-track">
          <div className="thesis-bar-fill" style={{ width: `${evidencePct}%`, background: evColor }} />
        </div>
        <span className="thesis-bar-value" style={{ color: evColor }}>
          {evidencePct}%
          {evDeltaPct !== 0 && (
            <span style={{ fontSize: 9, marginLeft: 3, color: evDeltaPct > 0 ? '#34d399' : '#f87171' }}>
              ({evDeltaPct > 0 ? '+' : ''}{evDeltaPct})
            </span>
          )}
        </span>
      </div>

      {/* Gap annotation */}
      {Math.abs(gap) >= 25 && (
        <div className={`thesis-gap-annotation ${gap > 0 ? 'amber' : 'green'}`}>
          {gap > 0
            ? `⚠ conviction ahead of evidence by ${gap}pts`
            : `evidence ahead of your conviction by ${Math.abs(gap)}pts — size up?`
          }
        </div>
      )}

      {/* Evidence trend */}
      {history.length >= 2 && (
        <>
          <div className="thesis-trend-label">Evidence trend (6Q)</div>
          <EvidenceTrend history={history} width={220} height={48} color={evColor} />
        </>
      )}

      {/* Strongest challenge */}
      <div className="thesis-challenge-block">
        <div className="thesis-challenge-header">── STRONGEST CHALLENGE ──────────────────</div>
        {strongestChallenge ? (
          <>
            <div className="thesis-challenge-voice">
              <span
                style={{
                  width: 24, height: 24, borderRadius: '50%', display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  background: strongestChallenge.avatarColor + '28',
                  color: strongestChallenge.avatarColor,
                  fontSize: 9, fontWeight: 800, flexShrink: 0,
                }}
              >
                {strongestChallenge.avatarInitials}
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                {strongestChallenge.speaker}
              </span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                · {strongestChallenge.company}
              </span>
            </div>
            <div className="thesis-challenge-quote">
              {strongestChallenge.quote}
            </div>
          </>
        ) : (
          <p className="thesis-challenge-empty">
            No credible challenge on record this quarter — be suspicious.
          </p>
        )}
      </div>

      {/* Themes row */}
      {themeNeighbors.length > 0 && (
        <div className="thesis-themes-row">
          {themeNeighbors.slice(0, 4).map(tn => (
            <span key={tn.entity.id} className="thesis-theme-chip">
              {(tn.entity as Theme).label}
              {' '}
              <span style={{ opacity: 0.6 }}>●{(tn.entity as Theme).status}</span>
            </span>
          ))}
        </div>
      )}

      {/* Positions */}
      {positions.length > 0 && (
        <div className="thesis-positions-row">
          {positions.slice(0, 6).map(h => (
            <span key={h.id} className="thesis-position-chip">
              {h.ticker}
              {h.inPortfolio && <span className="thesis-position-yours"> ● yours</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
