import type { ThesisValidationSignal, EngineGraph, Instrument } from './types'
import type { GraphMetrics } from './metrics'
import type { QuarterPoint } from '@/lib/data/history'
import { thesisEvidenceHistory } from '@/lib/data/history'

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
