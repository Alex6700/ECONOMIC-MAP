// ─── The Distance Spec (V2_SPEC.md §1.2) ──────────────────────────────────────
//
// One authoritative formula set. Every place that computes a node radius or a
// semantic/affinity distance for Map v2 / Pulse / Beliefs / Threads must import
// from here rather than reimplementing the math.
//
// `components/EconomicMap.tsx` (Orbit, untouched per spec) keeps its own inline
// copy of the radius formulas — this module documents and centralizes the same
// formulas so future consumers don't have to re-derive them, without touching
// Orbit's file.

import type { EngineGraph, Theme, ThemeStatus } from './types'
import type { QuarterPoint } from '@/lib/data/history'
import { themes as allThemes } from '@/lib/data/seed'
import { getNeighbors } from './graph'

// ─── Node size ─────────────────────────────────────────────────────────────

// Holding radius: log-scale on market cap, so a $3T company doesn't dwarf a
// $10B one into a dot. Verbatim copy of EconomicMap.tsx's nodeRadius holding
// branch: `5 + Math.log10(Math.max(mc, 1)) * 5.0` (CCJ≈$27B → r≈12, AAPL≈$3.4T
// → r≈23).
export function holdingRadius(marketCapBn: number): number {
  return 5 + Math.log10(Math.max(marketCapBn, 1)) * 5.0
}

// Theme radius: verbatim copy of EconomicMap.tsx's nodeRadius theme branch —
// blends raw impact with portfolioWeightNorm (how much of the book touches
// this theme) so themes connected to real holdings read larger than an
// abstract theme with the same nominal impact score.
// `3 + (sqrt(impact) * 0.35 + portfolioWeightNorm * 0.65) * 11`
export function themeRadius(t: Theme, portfolioWeightNorm: number): number {
  return 3 + (Math.pow(t.impact, 0.5) * 0.35 + portfolioWeightNorm * 0.65) * 11
}

// ─── Theme intensity ───────────────────────────────────────────────────────
//
// themeIntensity(T) = normalize(breadthIndustries) * 0.5
//                    + normalize(|consensusShift|) * 0.5,  sign-aware
//
// Breadth alone rewards ubiquity even when nobody agrees on direction;
// |consensusShift| alone rewards a single hot theme with narrow reach.
// Blending both, then re-applying the sign of consensusShift, gives a single
// scalar in [-1, 1] that Pulse's theme field can rank and color by: magnitude
// drives size, sign drives heating (+) vs cooling (-) tint.
//
// Normalization denominators are the max breadthIndustries / max
// |consensusShift| across the full seed theme set — computed here (not passed
// in) to keep the call signature to a single argument, matching the spec.
const MAX_BREADTH = Math.max(...allThemes.map(t => t.breadthIndustries), 1)
const MAX_ABS_SHIFT = Math.max(...allThemes.map(t => Math.abs(t.consensusShift)), 1)

export function themeIntensity(t: Theme): number {
  const breadthNorm = t.breadthIndustries / MAX_BREADTH
  const shiftNorm = Math.abs(t.consensusShift) / MAX_ABS_SHIFT
  const magnitude = breadthNorm * 0.5 + shiftNorm * 0.5
  return t.consensusShift < 0 ? -magnitude : magnitude
}

// ─── Semantic distance ─────────────────────────────────────────────────────
//
// Generalizes metrics.ts's `_holdingAffinity` Jaccard computation (which was
// holding-only) to any two graph entities: build each entity's "connected
// theme set" (its direct-neighbor themes; if the entity IS a theme, include
// itself so identity gives distance 0), then Jaccard-similarity the two sets
// and invert. This reproduces holdingAffinity's exact numbers for two
// holdings — same edges, same set-overlap math — while also working for
// theses (their themeIds are direct edges) and themes.
function connectedThemeIds(id: string, graph: EngineGraph): Set<string> {
  const result = new Set<string>()
  const entity = graph.nodes.get(id)
  if (entity?.type === 'theme') result.add(id)
  for (const n of getNeighbors(graph, id)) {
    if (n.entity.type === 'theme') result.add(n.entity.id)
  }
  return result
}

export function semanticDistance(aId: string, bId: string, graph: EngineGraph): number {
  const aSet = connectedThemeIds(aId, graph)
  const bSet = connectedThemeIds(bId, graph)
  let intersection = 0
  for (const t of aSet) if (bSet.has(t)) intersection++
  const union = aSet.size + bSet.size - intersection
  const jaccard = union > 0 ? intersection / union : 0
  return 1 - jaccard
}

// ─── Momentum classification ───────────────────────────────────────────────
//
// Drives color in Pulse's theme field. A theme whose ThemeStatus is 'forming'
// doesn't have enough of a track record for a heating/cooling read yet — it's
// reported as 'forming' regardless of its short history. Otherwise, momentum
// is read off the most recent quarter-over-quarter delta in its history
// series: a change of at least 1 point (the smallest meaningful move in this
// dataset's consensusShift/evidence scales) in either direction is
// heating/cooling; anything smaller is 'stable'.
export type Momentum = 'heating' | 'cooling' | 'stable' | 'emerging'

const MOMENTUM_DELTA_THRESHOLD = 1

export function classifyMomentum(history: QuarterPoint[], status: ThemeStatus): Momentum {
  if (status === 'emerging') return 'emerging'
  if (history.length < 2) return 'stable'
  const last = history[history.length - 1].value
  const prev = history[history.length - 2].value
  const delta = last - prev
  if (delta >= MOMENTUM_DELTA_THRESHOLD) return 'heating'
  if (delta <= -MOMENTUM_DELTA_THRESHOLD) return 'cooling'
  return 'stable'
}
