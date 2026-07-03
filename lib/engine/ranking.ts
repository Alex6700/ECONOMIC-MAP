import type { ThesisValidationSignal, EngineGraph, Instrument } from './types'
import type { GraphMetrics } from './metrics'
import type { QuarterPoint } from '@/lib/data/history'
import { thesisEvidenceHistory } from '@/lib/data/history'
import { buildChorus } from './chorus'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SignalScore {
  relevance: number          // 0–1, primary sort key
  hops: number               // chain.length - 1
  sectorsCrossed: number     // distinct sectors among holdings adjacent to chain nodes + affectedHoldings
  farConnection: boolean     // hops >= 3 && sectorsCrossed >= 2
  evidenceDelta: number      // signed change of thesis evidence vs previous quarter (from history)
  portfolioImpact: number    // 0–1 normalized (raw before normalization stored here)
}

export interface RankedSignal {
  signal: ThesisValidationSignal
  score: SignalScore
}

// ─── Score a single signal ────────────────────────────────────────────────────

export function scoreSignal(
  s: ThesisValidationSignal,
  graph: EngineGraph,
  metrics: GraphMetrics,
): SignalScore {
  const hops = s.chain.length - 1

  // Sectors from affectedHoldings (resolve holding entity from graph)
  const sectors = new Set<string>()
  for (const ah of s.affectedHoldings) {
    const entity = graph.nodes.get(ah.id)
    if (entity?.type === 'holding') {
      sectors.add((entity as Instrument).sector)
    }
  }
  // Also add sectors from intermediate chain nodes (holdings mid-chain)
  for (const step of s.chain) {
    if (step.type === 'holding') {
      const entity = graph.nodes.get(step.node)
      if (entity?.type === 'holding') {
        sectors.add((entity as Instrument).sector)
      }
    }
  }
  const sectorsCrossed = sectors.size

  // portfolioImpact = Σ impact of affectedHoldings where inPortfolio
  let rawPortfolioImpact = 0
  for (const ah of s.affectedHoldings) {
    const entity = graph.nodes.get(ah.id)
    if (entity?.type === 'holding' && (entity as Instrument).inPortfolio) {
      rawPortfolioImpact += (entity as Instrument).impact
    }
  }

  // evidenceDelta = final evidence point - penultimate evidence point for this thesis
  const history = thesisEvidenceHistory[s.thesisId]
  let evidenceDelta = 0
  if (history && history.length >= 2) {
    const last = history[history.length - 1].value
    const prev = history[history.length - 2].value
    evidenceDelta = last - prev
  }

  const farConnection = hops >= 3 && sectorsCrossed >= 2

  return {
    relevance: 0, // computed in rankSignals after normalization
    hops,
    sectorsCrossed,
    farConnection,
    evidenceDelta,
    portfolioImpact: rawPortfolioImpact,
  }
}

// ─── Rank signals for a day ───────────────────────────────────────────────────

export function rankSignals(
  signals: ThesisValidationSignal[],
  graph: EngineGraph,
  metrics: GraphMetrics,
): RankedSignal[] {
  if (signals.length === 0) return []

  // Score all signals (raw)
  const rawScores = signals.map(s => ({
    signal: s,
    score: scoreSignal(s, graph, metrics),
  }))

  // Normalize portfolioImpact to [0,1] across the set
  const maxPortfolio = Math.max(...rawScores.map(r => r.score.portfolioImpact), 0.01)

  // distance = min(1, (hops - 1) / 4) * 0.6 + min(1, (sectorsCrossed - 1) / 3) * 0.4
  const distances = rawScores.map(r => {
    const { hops, sectorsCrossed } = r.score
    return Math.min(1, (hops - 1) / 4) * 0.6 + Math.min(1, (sectorsCrossed - 1) / 3) * 0.4
  })
  const maxDistance = Math.max(...distances, 0.01)

  // Normalize evidenceDelta to [0,1] (use absolute value for weight, preserve sign)
  const absDeltas = rawScores.map(r => Math.abs(r.score.evidenceDelta))
  const maxAbsDelta = Math.max(...absDeltas, 0.01)

  // Compute final relevance
  const ranked = rawScores.map((r, i) => {
    const portfolioImpact = r.score.portfolioImpact / maxPortfolio
    const absDeltaNorm = Math.abs(r.score.evidenceDelta) / maxAbsDelta
    const distanceNorm = distances[i] / maxDistance

    // relevance = 0.45 * portfolioImpact + 0.30 * |evidenceDelta| + 0.25 * distance
    const relevance = 0.45 * portfolioImpact + 0.30 * absDeltaNorm + 0.25 * distanceNorm

    return {
      signal: r.signal,
      score: {
        ...r.score,
        portfolioImpact,
        relevance,
      },
    }
  })

  // Sort descending by relevance
  return ranked.sort((a, b) => b.score.relevance - a.score.relevance)
}

// ─── Helper: get distinct dates in descending order ──────────────────────────

export function getSignalDates(signals: ThesisValidationSignal[]): string[] {
  const dates = new Set(signals.map(s => s.date))
  return [...dates].sort((a, b) => b.localeCompare(a))
}

// ─── Helper: filter signals by date and rank them ────────────────────────────

export function getRankedSignalsForDay(
  day: string,
  allSignals: ThesisValidationSignal[],
  graph: EngineGraph,
  metrics: GraphMetrics,
): RankedSignal[] {
  const daySignals = allSignals.filter(s => s.date === day)
  return rankSignals(daySignals, graph, metrics)
}

// ─── Helper: get evidence delta for a thesis on a given day ──────────────────

export function getEvidenceDeltaForThesis(thesisId: string): number {
  const history = thesisEvidenceHistory[thesisId]
  if (!history || history.length < 2) return 0
  return history[history.length - 1].value - history[history.length - 2].value
}

// ─── Helper: get previous and current evidence values ────────────────────────

export function getEvidenceRange(thesisId: string): { prev: number; current: number } {
  const history = thesisEvidenceHistory[thesisId]
  if (!history || history.length < 2) return { prev: 0, current: 0 }
  const last = history[history.length - 1]
  const prev = history[history.length - 2]
  return { prev: prev.value, current: last.value }
}

// ─── Pulse top control bar: resolveDateRange (V2_SPEC.md §2.2) ───────────────
//
// Coarse date-range selector for Pulse's preset buttons. Widens the window
// backward from the most recent available signal date by a fixed number of
// days per preset, then CLAMPS the start to the earliest date the seed
// actually has — this is the "do not overclaim" rule: if the seed only spans
// 3 days, Week/Month/Quarter/6M all resolve to the same "all available
// signals" range rather than any of them rendering an empty state. Local type
// union (not imported from lib/store) — lib/engine stays independent of the
// zustand store layer; the literal type is structurally identical to
// store.ts's `TimeRangePreset`.

export type DateRangePreset = 'today' | 'week' | 'month' | 'quarter' | '6m'

export interface DateRange {
  start: string
  end: string
}

const PRESET_DAYS_BACK: Record<DateRangePreset, number> = {
  today: 0,
  week: 7,
  month: 30,
  quarter: 90,
  '6m': 182,
}

export function resolveDateRange(preset: DateRangePreset, availableDates: string[]): DateRange {
  if (availableDates.length === 0) {
    const today = new Date().toISOString().slice(0, 10)
    return { start: today, end: today }
  }

  const sorted = [...availableDates].sort()
  const earliest = sorted[0]
  const latest = sorted[sorted.length - 1]

  const end = latest
  const endDate = new Date(`${latest}T00:00:00Z`)
  endDate.setUTCDate(endDate.getUTCDate() - PRESET_DAYS_BACK[preset])
  let start = endDate.toISOString().slice(0, 10)

  // Clamp: never claim a range wider than the data actually supports.
  if (start < earliest) start = earliest

  return { start, end }
}

export function filterSignalsByDateRange(
  signals: ThesisValidationSignal[],
  range: DateRange,
): ThesisValidationSignal[] {
  return signals.filter(s => s.date >= range.start && s.date <= range.end)
}

export function getRankedSignalsForRange(
  range: DateRange,
  allSignals: ThesisValidationSignal[],
  graph: EngineGraph,
  metrics: GraphMetrics,
): RankedSignal[] {
  return rankSignals(filterSignalsByDateRange(allSignals, range), graph, metrics)
}

// ─── Ranked delta rail: classifyStoryType (V2_SPEC.md §2.4) ──────────────────
//
// Every ranked signal gets exactly one visual signature. Checks run in the
// order documented below — first match wins — matching the spec's pseudocode
// ordering verbatim:
//   macro:          chain[0] is a voice whose company is a central bank / gov body
//   chorus:         >=3 voices connected to the lead theme (via chorus.ts)
//   divergence:     chorus.ts finds both supports and refutes stances on that theme
//   far_connection: score.farConnection === true (existing)
//   portfolio:      default fallback — signal directly touches >=1 held instrument

export type StoryType = 'macro' | 'chorus' | 'divergence' | 'far_connection' | 'portfolio'

// Not exhaustive — covers the central-bank/gov voices present in this dataset
// (Fed Chair Powell) plus common real-world names, so the classifier keeps
// working if more macro voices are added to seed.ts later.
const CENTRAL_BANK_GOV_PATTERN =
  /federal reserve|central bank|treasury|ministry of finance|european central bank|bank of england|bank of japan|white house/i

function isCentralBankOrGov(company: string): boolean {
  return CENTRAL_BANK_GOV_PATTERN.test(company)
}

// The "lead theme" for a signal is the first theme-type step in its causal
// chain — the theme the chain's evidence is anchored to before it fans out
// into holdings.
function leadThemeId(signal: ThesisValidationSignal): string | null {
  const step = signal.chain.find(c => c.type === 'theme')
  return step ? step.node : null
}

export function classifyStoryType(
  signal: ThesisValidationSignal,
  score: SignalScore,
  graph: EngineGraph,
): StoryType {
  const firstStep = signal.chain[0]
  if (firstStep?.type === 'voice') {
    const entity = graph.nodes.get(firstStep.node)
    if (entity?.type === 'voice' && isCentralBankOrGov(entity.company)) return 'macro'
  }

  const themeId = leadThemeId(signal)
  if (themeId) {
    const chorus = buildChorus(themeId, graph)
    if (chorus.length >= 3) return 'chorus'
    const hasSupports = chorus.some(c => c.stance === 'supports')
    const hasRefutes = chorus.some(c => c.stance === 'refutes')
    if (hasSupports && hasRefutes) return 'divergence'
  }

  if (score.farConnection) return 'far_connection'

  return 'portfolio'
}
