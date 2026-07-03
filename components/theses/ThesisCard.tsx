'use client'

// ─── Beliefs thesis card (V2_SPEC.md §3.2) ────────────────────────────────────
//
// Full rebuild, not an incremental patch. Structured as a gauge pair since the
// core question is "conviction vs evidence, diverging or not": header (kept),
// twin gauges (new, GaugePair.tsx), EvidenceTrend sparkline (existing, kept)
// that expands the shared EvidenceDrilldown inline on click (no side drawer),
// a new Falsifiers section with a live "trending against you" status check,
// the existing Strongest Challenge block (kept as-is), and a new Flip toggle
// that re-renders buildChorus() filtered to refuting voices.

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { Thesis, Voice, Theme, Instrument, EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import type { NeighborInfo } from '@/lib/engine/graph'
import { getNeighbors } from '@/lib/engine/graph'
import { buildChorus } from '@/lib/engine/chorus'
import { thesisEvidenceHistory } from '@/lib/data/history'
import { falsifiers } from '@/lib/data/falsifiers'
import { themes as allThemes } from '@/lib/data/seed'
import EvidenceTrend from './EvidenceTrend'
import GaugePair from './GaugePair'
import EvidenceDrilldown from '@/components/shared/EvidenceDrilldown'

interface Props {
  thesis: Thesis
  graph: EngineGraph
  metrics: GraphMetrics
  /** Ref callback so the page can scrollIntoView() this card from the onboarding banner's Edit action. */
  innerRef?: (el: HTMLDivElement | null) => void
}

// Falsifier live-status check (§3.2): does any theme connected to this thesis
// currently show a negative consensusShift? If several do, the most negative
// one is the sharpest "trending against you" signal, so that's what's named.
function findWorstTrendingTheme(themeIds: string[]): Theme | null {
  const negatives = themeIds
    .map(id => allThemes.find(t => t.id === id))
    .filter((t): t is Theme => !!t && t.consensusShift < 0)
  if (negatives.length === 0) return null
  return [...negatives].sort((a, b) => a.consensusShift - b.consensusShift)[0]
}

// Lowercases the claim's leading word so it reads naturally after "...it's
// because", except when that word is an acronym (e.g. "AI", "US", "GPU") —
// those stay capitalized rather than becoming an awkward "aI"/"uS".
function lowerFirstChar(s: string): string {
  if (s.length === 0) return s
  const firstWord = s.match(/^[A-Za-z]+/)?.[0]
  if (firstWord && firstWord.length > 1 && firstWord === firstWord.toUpperCase()) return s
  return s.charAt(0).toLowerCase() + s.slice(1)
}

export default function ThesisCard({ thesis, graph, metrics, innerRef }: Props) {
  const [evidenceExpanded, setEvidenceExpanded] = useState(false)
  const [flipped, setFlipped] = useState(false)

  const convictionPct = Math.round(thesis.conviction * 100)
  const evidenceScore = metrics.evidenceScore.get(thesis.id) ?? 0
  const evidencePct = Math.round(evidenceScore * 100)
  const convColor = thesis.conviction >= 0.75 ? '#34d399' : thesis.conviction >= 0.55 ? '#fbbf24' : '#f87171'
  const evColor = evidencePct >= 60 ? '#34d399' : evidencePct >= 30 ? '#fbbf24' : '#f87171'

  const history = thesisEvidenceHistory[thesis.id] ?? []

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
  // (existing logic, unchanged — kept verbatim from the pre-rebuild card).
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

  // Falsifiers (§3.2, new) — authored bullets + live "trending against you" check.
  const falsifierBullets = falsifiers[thesis.id] ?? []
  const watchTheme = findWorstTrendingTheme(thesis.themeIds)

  // Flip view (§3.2, new) — buildChorus() filtered to refutes, sorted by
  // voice impact descending, with a dynamically-authored reframed headline.
  const chorus = useMemo(() => buildChorus(thesis.id, graph), [thesis.id, graph])
  const refuters = useMemo(
    () => chorus.filter(c => c.stance === 'refutes').sort((a, b) => b.voice.impact - a.voice.impact),
    [chorus],
  )
  const topRefuter = refuters[0]
  const flipHeadline = topRefuter
    ? `If this thesis is wrong, it's because ${lowerFirstChar(topRefuter.voice.claims[0] ?? topRefuter.voice.quote)}.`
    : null

  return (
    <div className="thesis-card" ref={innerRef} id={`thesis-card-${thesis.id}`}>
      {/* Header (kept) */}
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

      {/* Twin gauges — the single most important visual in Beliefs */}
      <GaugePair convictionPct={convictionPct} evidencePct={evidencePct} convColor={convColor} evColor={evColor} />

      {/* Evidence trend — click expands the shared EvidenceDrilldown inline */}
      {history.length >= 2 && (
        <button
          type="button"
          className="thesis-evidence-toggle"
          onClick={() => setEvidenceExpanded(x => !x)}
          aria-expanded={evidenceExpanded}
        >
          <span className="thesis-trend-label">Evidence trend (6Q) {evidenceExpanded ? '▾' : '▸'}</span>
          <EvidenceTrend history={history} width={220} height={48} color={evColor} />
        </button>
      )}
      {evidenceExpanded && (
        <div className="thesis-evidence-drilldown">
          <EvidenceDrilldown entityId={thesis.id} graph={graph} metrics={metrics} />
        </div>
      )}

      {/* Falsifiers (new) */}
      {falsifierBullets.length > 0 && (
        <div className="thesis-falsifiers-block">
          <div className="thesis-falsifiers-header">── FALSIFIERS — WHAT WOULD PROVE THIS WRONG ──</div>
          <ul className="thesis-falsifiers-list">
            {falsifierBullets.map((bullet, i) => (
              <li key={i} className="thesis-falsifier-item">
                <span className="thesis-falsifier-text">{bullet}</span>
                {watchTheme && i === 0 && (
                  <span className="thesis-falsifier-watch">
                    watch: {watchTheme.label} is trending against you
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Strongest challenge (existing logic, kept) */}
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

      {/* Flip view (new) */}
      <div className="thesis-flip-block">
        <button
          type="button"
          className="thesis-flip-toggle"
          onClick={() => setFlipped(f => !f)}
          aria-expanded={flipped}
        >
          {flipped ? '↩ Back to the base case' : 'Flip — see the opposing case'}
        </button>
        {flipped && (
          <div className="thesis-flip-panel">
            {refuters.length === 0 ? (
              <p className="thesis-flip-empty">No refuting voices on record for this thesis yet.</p>
            ) : (
              <>
                <p className="thesis-flip-headline">{flipHeadline}</p>
                <div className="thesis-flip-voices">
                  {refuters.map(r => (
                    <div key={r.voice.id} className="thesis-flip-voice">
                      <span
                        className="thesis-flip-avatar"
                        style={{ background: r.voice.avatarColor + '28', color: r.voice.avatarColor }}
                      >
                        {r.voice.avatarInitials}
                      </span>
                      <div className="thesis-flip-voice-body">
                        <div className="thesis-flip-voice-name-row">
                          <span className="thesis-flip-voice-name">{r.voice.speaker}</span>
                          <span className="thesis-flip-voice-co">{r.voice.company}</span>
                        </div>
                        <p className="thesis-flip-voice-quote">{r.voice.quote}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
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

      {/* Open in Threads (§3.2/§5.2) — same visual pattern as StoryCard's
          "Open in Map"/"Open in Threads" footer links (.story-card-links /
          .story-card-link), reused here under a thesis-scoped class name. */}
      <div className="thesis-card-links">
        <Link href={`/threads/${thesis.id}`} className="thesis-card-link">Open in Threads →</Link>
      </div>
    </div>
  )
}
