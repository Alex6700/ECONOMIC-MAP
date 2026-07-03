'use client'

// ─── Belief detail panel (Beliefs rebuild) ────────────────────────────────────
//
// The expanded content for a selected worldview row. Every kind gets the
// branch diagram; 'thesis' rows additionally get the full gauge pair,
// falsifiers, strongest challenge, and Flip view (logic carried over from
// the old ThesisCard, now scoped to a single expanded row instead of a
// permanent card). 'inferred' rows get an Adopt/Trim prompt when Mind is
// still unconfirmed. 'freeform' rows get a Trim option and an honest note
// when the composer's keyword match found nothing.

import { useMemo, useState } from 'react'
import type { EngineGraph, Theme, Voice } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import type { WorldviewRow } from '@/lib/engine/worldview'
import { aggregatedChorus } from '@/lib/engine/worldview'
import { getNeighbors } from '@/lib/engine/graph'
import { falsifiers } from '@/lib/data/falsifiers'
import { thesisEvidenceHistory } from '@/lib/data/history'
import { themes as allThemes } from '@/lib/data/seed'
import GaugePair from '@/components/theses/GaugePair'
import EvidenceTrend from '@/components/theses/EvidenceTrend'
import EvidenceDrilldown from '@/components/shared/EvidenceDrilldown'
import BeliefBranch from './BeliefBranch'

interface Props {
  row: WorldviewRow
  graph: EngineGraph
  metrics: GraphMetrics
  onAdopt?: () => void
  onTrim?: () => void
}

function findWorstTrendingTheme(themeIds: string[]): Theme | null {
  const negatives = themeIds
    .map(id => allThemes.find(t => t.id === id))
    .filter((t): t is Theme => !!t && t.consensusShift < 0)
  if (negatives.length === 0) return null
  return [...negatives].sort((a, b) => a.consensusShift - b.consensusShift)[0]
}

function lowerFirstChar(s: string): string {
  if (s.length === 0) return s
  const firstWord = s.match(/^[A-Za-z]+/)?.[0]
  if (firstWord && firstWord.length > 1 && firstWord === firstWord.toUpperCase()) return s
  return s.charAt(0).toLowerCase() + s.slice(1)
}

function ThesisExtras({ row, graph, metrics }: { row: WorldviewRow; graph: EngineGraph; metrics: GraphMetrics }) {
  const [evidenceExpanded, setEvidenceExpanded] = useState(false)
  const [flipped, setFlipped] = useState(false)

  const history = thesisEvidenceHistory[row.id] ?? []
  const convColor = row.mindScore !== null && row.mindScore >= 75 ? '#34d399' : row.mindScore !== null && row.mindScore >= 55 ? '#fbbf24' : '#f87171'
  const evColor = row.marketScore !== null && row.marketScore >= 60 ? '#34d399' : row.marketScore !== null && row.marketScore >= 30 ? '#fbbf24' : '#f87171'

  let strongestChallenge: Voice | null = null
  let challengeScore = 0
  for (const themeId of row.themeIds) {
    for (const nb of getNeighbors(graph, themeId)) {
      if (nb.entity.type !== 'voice') continue
      const v = nb.entity as Voice
      if (v.direction !== 'bearish') continue
      const score = v.impact * v.confidence
      if (score > challengeScore) { challengeScore = score; strongestChallenge = v }
    }
  }

  const falsifierBullets = falsifiers[row.id] ?? []
  const watchTheme = findWorstTrendingTheme(row.themeIds)

  const chorus = useMemo(() => aggregatedChorus(row.themeIds, graph), [row.themeIds, graph])
  const refuters = useMemo(
    () => chorus.filter(c => c.stance === 'refutes').sort((a, b) => b.voice.impact - a.voice.impact),
    [chorus],
  )
  const topRefuter = refuters[0]
  const flipHeadline = topRefuter
    ? `If this belief is wrong, it's because ${lowerFirstChar(topRefuter.voice.claims[0] ?? topRefuter.voice.quote)}.`
    : null

  return (
    <>
      {row.mindScore !== null && row.marketScore !== null && (
        <GaugePair convictionPct={row.mindScore} evidencePct={row.marketScore} convColor={convColor} evColor={evColor} />
      )}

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
          <EvidenceDrilldown entityId={row.id} graph={graph} metrics={metrics} />
        </div>
      )}

      {falsifierBullets.length > 0 && (
        <div className="thesis-falsifiers-block">
          <div className="thesis-falsifiers-header">── FALSIFIERS — WHAT WOULD PROVE THIS WRONG ──</div>
          <ul className="thesis-falsifiers-list">
            {falsifierBullets.map((bullet, i) => (
              <li key={i} className="thesis-falsifier-item">
                <span className="thesis-falsifier-text">{bullet}</span>
                {watchTheme && i === 0 && (
                  <span className="thesis-falsifier-watch">watch: {watchTheme.label} is trending against you</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="thesis-challenge-block">
        <div className="thesis-challenge-header">── STRONGEST CHALLENGE ──────────────────</div>
        {strongestChallenge ? (
          <>
            <div className="thesis-challenge-voice">
              <span
                style={{
                  width: 24, height: 24, borderRadius: '50%', display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  background: strongestChallenge.avatarColor + '28', color: strongestChallenge.avatarColor,
                  fontSize: 9, fontWeight: 800, flexShrink: 0,
                }}
              >
                {strongestChallenge.avatarInitials}
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>{strongestChallenge.speaker}</span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>· {strongestChallenge.company}</span>
            </div>
            <div className="thesis-challenge-quote">{strongestChallenge.quote}</div>
          </>
        ) : (
          <p className="thesis-challenge-empty">No credible challenge on record this quarter — be suspicious.</p>
        )}
      </div>

      <div className="thesis-flip-block">
        <button type="button" className="thesis-flip-toggle" onClick={() => setFlipped(f => !f)} aria-expanded={flipped}>
          {flipped ? '↩ Back to the base case' : 'Flip — see the opposing case'}
        </button>
        {flipped && (
          <div className="thesis-flip-panel">
            {refuters.length === 0 ? (
              <p className="thesis-flip-empty">No refuting voices on record for this belief yet.</p>
            ) : (
              <>
                <p className="thesis-flip-headline">{flipHeadline}</p>
                <div className="thesis-flip-voices">
                  {refuters.map(r => (
                    <div key={r.voice.id} className="thesis-flip-voice">
                      <span className="thesis-flip-avatar" style={{ background: r.voice.avatarColor + '28', color: r.voice.avatarColor }}>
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
    </>
  )
}

export default function BeliefDetail({ row, graph, metrics, onAdopt, onTrim }: Props) {
  return (
    <div className="belief-detail">
      <BeliefBranch row={row} graph={graph} />

      {row.kind === 'thesis' && <ThesisExtras row={row} graph={graph} metrics={metrics} />}

      {row.kind === 'inferred' && !row.mindConfirmed && (
        <div className="belief-detail-prompt">
          <p>Your portfolio expresses this view — you&rsquo;ve never said whether you actually hold it.</p>
          <div className="belief-detail-prompt-actions">
            <button type="button" className="primary" onClick={onAdopt}>Adopt — yes, I believe this</button>
            <button type="button" onClick={onTrim}>Trim — not my belief</button>
          </div>
        </div>
      )}

      {row.kind === 'freeform' && row.themeIds.length === 0 && (
        <p className="belief-detail-nomatch">
          No existing theme matched this belief closely enough to score it yet — it stays on your board as a stated view with no market read.
        </p>
      )}

      {(row.kind === 'inferred' || row.kind === 'freeform') && (row.mindConfirmed || row.kind === 'freeform') && (
        <div className="belief-detail-footer">
          {row.kind === 'inferred' && (
            <button type="button" className="belief-detail-trim-link" onClick={onTrim}>Trim this belief</button>
          )}
          {row.kind === 'freeform' && (
            <button type="button" className="belief-detail-trim-link" onClick={onTrim}>Remove from worldview</button>
          )}
        </div>
      )}
    </div>
  )
}
