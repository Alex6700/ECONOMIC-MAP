import type { EngineGraph, Theme, Instrument, ThesisValidationSignal } from './types'

// ─── Derived metric types ─────────────────────────────────────────────────────
//
// All values are computed from the engine graph + current signals.
// None of these fields live in the source data model — they're derived on the
// frontend until the backend begins producing them.
//
// Naming aligns with the formal metric spec:
//   portfolioWeight    = Σ (holding.impact × edge.strength) per theme
//   thematicExposure   = validated_themes / connected_themes per holding
//   evidenceScore      = validated_signals / total_signals per thesis
//   holdingAffinity    = Jaccard theme-overlap per holding pair

export interface GraphMetrics {
  portfolioWeight: Map<string, number>                  // themeId → raw weight
  portfolioWeightMax: number                            // for normalisation to [0,1]
  thematicExposure: Map<string, number>                 // holdingId → [0,1]
  evidenceScore: Map<string, number>                    // thesisId  → [0,1]
  holdingAffinity: Map<string, Map<string, number>>     // holdingId → holdingId → Jaccard (≥0.30 only)
}

export function computeMetrics(
  graph: EngineGraph,
  signals: ThesisValidationSignal[],
): GraphMetrics {
  const portfolioWeight = _portfolioWeight(graph)
  const portfolioWeightMax = Math.max(...portfolioWeight.values(), 0.01)
  return {
    portfolioWeight,
    portfolioWeightMax,
    thematicExposure: _thematicExposure(graph),
    evidenceScore:    _evidenceScore(signals),
    holdingAffinity:  _holdingAffinity(graph),
  }
}

// ─── Computations ─────────────────────────────────────────────────────────────

function _edges(graph: EngineGraph, nodeId: string) {
  return [
    ...(graph.edgesBySource.get(nodeId) ?? []),
    ...(graph.edgesByTarget.get(nodeId) ?? []),
  ]
}

function _neighborId(edge: { source: string; target: string }, nodeId: string) {
  return edge.source === nodeId ? edge.target : edge.source
}

// portfolioWeight(T) = Σ holding.impact × edge.strength for all holdings connected to T
function _portfolioWeight(graph: EngineGraph): Map<string, number> {
  const result = new Map<string, number>()
  for (const [id, entity] of graph.nodes) {
    if (entity.type !== 'theme') continue
    let weight = 0
    for (const e of _edges(graph, id)) {
      const nb = graph.nodes.get(_neighborId(e, id))
      if (nb?.type === 'holding') weight += (nb as Instrument).impact * e.strength
    }
    result.set(id, weight)
  }
  return result
}

// thematicExposure(H) = themes with consensusShift > 0 AND conflictScore < 50 / total connected themes
function _thematicExposure(graph: EngineGraph): Map<string, number> {
  const result = new Map<string, number>()
  for (const [id, entity] of graph.nodes) {
    if (entity.type !== 'holding') continue
    const connected: Theme[] = []
    for (const e of _edges(graph, id)) {
      const nb = graph.nodes.get(_neighborId(e, id))
      if (nb?.type === 'theme') connected.push(nb as Theme)
    }
    if (connected.length === 0) { result.set(id, 0); continue }
    const positive = connected.filter(t => t.consensusShift > 0 && t.conflictScore < 50).length
    result.set(id, positive / connected.length)
  }
  return result
}

// evidenceScore(T) = validated signals / total signals this quarter for thesis T
function _evidenceScore(signals: ThesisValidationSignal[]): Map<string, number> {
  const byThesis = new Map<string, ThesisValidationSignal[]>()
  for (const s of signals) {
    if (!byThesis.has(s.thesisId)) byThesis.set(s.thesisId, [])
    byThesis.get(s.thesisId)!.push(s)
  }
  const result = new Map<string, number>()
  for (const [thesisId, sigs] of byThesis) {
    const validated = sigs.filter(s => s.status === 'validated').length
    result.set(thesisId, sigs.length > 0 ? validated / sigs.length : 0)
  }
  return result
}

// holdingAffinity(A, B) = Jaccard similarity on connected theme sets
// Only stored for pairs with similarity ≥ 0.30
function _holdingAffinity(graph: EngineGraph): Map<string, Map<string, number>> {
  const holdingThemes = new Map<string, Set<string>>()
  for (const [id, entity] of graph.nodes) {
    if (entity.type !== 'holding') continue
    const themes = new Set<string>()
    for (const e of _edges(graph, id)) {
      const nbId = _neighborId(e, id)
      if (graph.nodes.get(nbId)?.type === 'theme') themes.add(nbId)
    }
    holdingThemes.set(id, themes)
  }

  const result = new Map<string, Map<string, number>>()
  const ids = [...holdingThemes.keys()]
  for (let i = 0; i < ids.length; i++) {
    const a = ids[i], aSet = holdingThemes.get(a)!
    for (let j = i + 1; j < ids.length; j++) {
      const b = ids[j], bSet = holdingThemes.get(b)!
      let intersection = 0
      for (const t of aSet) if (bSet.has(t)) intersection++
      const union = aSet.size + bSet.size - intersection
      const sim = union > 0 ? intersection / union : 0
      if (sim >= 0.30) {
        if (!result.has(a)) result.set(a, new Map())
        if (!result.has(b)) result.set(b, new Map())
        result.get(a)!.set(b, sim)
        result.get(b)!.set(a, sim)
      }
    }
  }
  return result
}
