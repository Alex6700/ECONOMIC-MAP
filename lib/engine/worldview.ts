// ─── Worldview engine (Beliefs section rebuild) ───────────────────────────────
//
// Every belief — whether it's one of the user's authored theses, a theme the
// portfolio is exposed to but the user has never stated a view on, or a
// belief typed into the composer — reduces to the same three verdicts:
//   Mind   — do you believe it? (stated conviction, or "confirm/dismiss" for
//            an inferred belief the portfolio implies but the user hasn't
//            spoken to yet)
//   Money  — does your portfolio express it? (holdings connected to the
//            belief's themes)
//   Market — does the evidence confirm it? (thesisEvidenceHistory for a
//            thesis; buildChorus supports/refutes for anything else)
// The interesting rows are where these three disagree — `classifyTension`
// picks exactly one of four states per row, and the board sorts by how loud
// the disagreement is.

import type { EngineGraph, Theme, Thesis, Instrument } from './types'
import type { GraphMetrics } from './metrics'
import { getNeighbors } from './graph'
import { buildChorus, type ChorusEntry } from './chorus'
import { theses as allTheses, themes as allThemes } from '@/lib/data/seed'

export type BeliefKind = 'thesis' | 'inferred' | 'freeform'
export type Tension = 'unconfirmed' | 'market_disagrees' | 'unexpressed' | 'quiet'

export interface AlignedHolding {
  ticker: string
  held: boolean   // false = a proposed expression, not yet owned
}

export interface WorldviewRow {
  id: string                  // thesis id / theme id (inferred) / 'freeform-<n>'
  kind: BeliefKind
  label: string
  direction?: 'long' | 'short'
  mindConfirmed: boolean
  mindScore: number | null    // 0-100; null when kind !== 'thesis' && !mindConfirmed
  moneyHoldings: AlignedHolding[]
  marketScore: number | null  // 0-100; thesis kind only
  marketSupports: number
  marketRefutes: number
  primaryThemeId: string | null
  themeIds: string[]
  tension: Tension
  tensionMagnitude: number    // sort key within a tension group, larger = louder
}

// ─── Money: holdings connected (1-hop) to any of a set of themes ─────────────

function alignedHoldings(themeIds: string[], graph: EngineGraph): AlignedHolding[] {
  const seen = new Map<string, boolean>()
  for (const themeId of themeIds) {
    for (const n of getNeighbors(graph, themeId)) {
      if (n.entity.type !== 'holding') continue
      const inst = n.entity as Instrument
      if (!seen.has(inst.ticker)) seen.set(inst.ticker, inst.inPortfolio)
    }
  }
  return [...seen.entries()].map(([ticker, held]) => ({ ticker, held }))
}

// ─── Thesis-kind rows ─────────────────────────────────────────────────────────

// Dedups a chorus across multiple themes by voice id, so a voice connected
// to two of a belief's themes is only counted/shown once. Exported so
// BeliefBranch can render real avatar chips rather than just the counts.
export function aggregatedChorus(themeIds: string[], graph: EngineGraph): ChorusEntry[] {
  const seen = new Set<string>()
  const result: ChorusEntry[] = []
  for (const themeId of themeIds) {
    for (const c of buildChorus(themeId, graph)) {
      if (seen.has(c.voice.id)) continue
      seen.add(c.voice.id)
      result.push(c)
    }
  }
  return result
}

function themeConnectedVoiceCounts(themeIds: string[], graph: EngineGraph): { supports: number; refutes: number } {
  const chorus = aggregatedChorus(themeIds, graph)
  return {
    supports: chorus.filter(c => c.stance === 'supports').length,
    refutes: chorus.filter(c => c.stance === 'refutes').length,
  }
}

function thesisRow(thesis: Thesis, graph: EngineGraph, metrics: GraphMetrics): WorldviewRow {
  const mindScore = Math.round(thesis.conviction * 100)
  const marketScoreRaw = metrics.evidenceScore.get(thesis.id) ?? 0
  const marketScore = Math.round(marketScoreRaw * 100)
  const { supports, refutes } = themeConnectedVoiceCounts(thesis.themeIds, graph)
  const holdings = alignedHoldings(thesis.themeIds, graph)

  return {
    id: thesis.id,
    kind: 'thesis',
    label: thesis.title,
    direction: thesis.direction,
    mindConfirmed: true,
    mindScore,
    moneyHoldings: holdings,
    marketScore,
    marketSupports: supports,
    marketRefutes: refutes,
    primaryThemeId: thesis.themeIds[0] ?? null,
    themeIds: thesis.themeIds,
    tension: 'quiet',       // set by classifyTension below
    tensionMagnitude: Math.abs(mindScore - marketScore) || 0,
  }
}

// ─── Inferred rows: themes the portfolio touches with no covering thesis ──────
// A theme "has no covering thesis" if it isn't in any Thesis.themeIds — the
// portfolio is expressing a view the user has never put into words.

export function themesWithoutThesis(): Theme[] {
  const covered = new Set(allTheses.flatMap(t => t.themeIds))
  return allThemes.filter(t => !covered.has(t.id))
}

function inferredRow(
  theme: Theme,
  graph: EngineGraph,
  metrics: GraphMetrics,
  confirmed: boolean,
): WorldviewRow {
  const holdings = alignedHoldings([theme.id], graph)
  const { supports, refutes } = themeConnectedVoiceCounts([theme.id], graph)
  const weight = metrics.portfolioWeight.get(theme.id) ?? 0

  return {
    id: theme.id,
    kind: 'inferred',
    label: theme.label,
    mindConfirmed: confirmed,
    mindScore: confirmed ? Math.round(Math.min(weight / metrics.portfolioWeightMax, 1) * 100) : null,
    moneyHoldings: holdings,
    marketScore: null,
    marketSupports: supports,
    marketRefutes: refutes,
    primaryThemeId: theme.id,
    themeIds: [theme.id],
    tension: 'quiet',
    tensionMagnitude: weight,
  }
}

// ─── Freeform: user-typed beliefs, matched to themes by keyword overlap ───────

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'will', 'be', 'i', 'believe', 'that', 'and',
  'or', 'to', 'of', 'in', 'on', 'for', 'this', 'it', 'my', 'think', 'going',
])

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(w => w.length > 2 && !STOPWORDS.has(w))
}

// Word-overlap score against a theme's label + description — a stand-in for
// real semantic matching until the backend has an embeddings index. Good
// enough for demo beliefs that touch existing themes; anything else matches
// nothing, which the composer surfaces honestly rather than faking a link.
export function matchThemesForText(text: string, limit = 3): Theme[] {
  const tokens = tokenize(text)
  if (tokens.length === 0) return []

  const scored = allThemes.map(theme => {
    const haystack = tokenize(`${theme.label} ${theme.description}`)
    const score = tokens.filter(t => haystack.some(h => h.includes(t) || t.includes(h))).length
    return { theme, score }
  })

  return scored
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(s => s.theme)
}

export function freeformRow(
  id: string,
  text: string,
  matchedThemes: Theme[],
  graph: EngineGraph,
): WorldviewRow {
  const themeIds = matchedThemes.map(t => t.id)
  const holdings = alignedHoldings(themeIds, graph)
  const { supports, refutes } = themeConnectedVoiceCounts(themeIds, graph)

  return {
    id,
    kind: 'freeform',
    label: text,
    mindConfirmed: true,
    mindScore: null,
    moneyHoldings: holdings,
    marketScore: null,
    marketSupports: supports,
    marketRefutes: refutes,
    primaryThemeId: themeIds[0] ?? null,
    themeIds,
    tension: 'quiet',
    tensionMagnitude: supports + refutes,
  }
}

// ─── Tension classification + sort ────────────────────────────────────────────
//
// Priority order (first match wins): an unconfirmed inferred belief always
// needs an answer first; then a thesis the market is actively refuting;
// then a stated belief with zero portfolio expression; everything else is
// quiet agreement and sinks to the bottom.

const TENSION_PRIORITY: Record<Tension, number> = {
  unconfirmed: 3,
  market_disagrees: 2,
  unexpressed: 1,
  quiet: 0,
}

function classifyTension(row: WorldviewRow): Tension {
  if (!row.mindConfirmed) return 'unconfirmed'
  const heldCount = row.moneyHoldings.filter(h => h.held).length
  if (heldCount === 0 && row.moneyHoldings.length > 0) return 'unexpressed'
  if (row.kind === 'thesis' && row.marketScore !== null) {
    if (row.marketScore <= 20 || row.marketRefutes > row.marketSupports) return 'market_disagrees'
  }
  return 'quiet'
}

export function computeWorldviewRows(
  graph: EngineGraph,
  metrics: GraphMetrics,
  confirmedInferredIds: Set<string>,
  dismissedIds: Set<string>,
  freeformBeliefs: Array<{ id: string; text: string }>,
): WorldviewRow[] {
  const rows: WorldviewRow[] = []

  for (const thesis of allTheses) {
    if (dismissedIds.has(thesis.id)) continue
    rows.push(thesisRow(thesis, graph, metrics))
  }

  for (const theme of themesWithoutThesis()) {
    if (dismissedIds.has(theme.id)) continue
    const holdings = alignedHoldings([theme.id], graph)
    if (!holdings.some(h => h.held)) continue // no portfolio signal -> not "inferred"
    rows.push(inferredRow(theme, graph, metrics, confirmedInferredIds.has(theme.id)))
  }

  for (const fb of freeformBeliefs) {
    if (dismissedIds.has(fb.id)) continue
    const matched = matchThemesForText(fb.text)
    rows.push(freeformRow(fb.id, fb.text, matched, graph))
  }

  for (const row of rows) row.tension = classifyTension(row)

  return rows.sort((a, b) => {
    const p = TENSION_PRIORITY[b.tension] - TENSION_PRIORITY[a.tension]
    if (p !== 0) return p
    return b.tensionMagnitude - a.tensionMagnitude
  })
}
