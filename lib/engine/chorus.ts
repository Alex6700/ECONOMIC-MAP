// ─── The Chorus primitive (V2_SPEC.md §1.3) ───────────────────────────────────
//
// Turns "which voices back this entity, and do they agree" into a single
// ordered list. Consumed directly by `evidence.ts` (the voices array in an
// EvidenceBundle IS a projection of buildChorus's output) and rendered as the
// vertical avatar+claim list described in the spec.

import type { EngineGraph, Voice } from './types'
import { getNeighbors } from './graph'

export interface ChorusEntry {
  voice: Voice
  stance: 'supports' | 'refutes' | 'qualifies'
  sequenceRank: number // 0 = earliest chronologically among this entity's voices
}

function edgeSignToStance(sign: 'positive' | 'negative' | 'neutral'): ChorusEntry['stance'] {
  if (sign === 'positive') return 'supports'
  if (sign === 'negative') return 'refutes'
  return 'qualifies'
}

// Voices attach directly to themes in this graph (voice --SUPPORTS/REFUTES-->
// theme edges); theses and holdings have no direct voice edges, so their
// chorus is assembled by hopping through their connected themes (1 hop) and
// collecting each theme's direct voice edges. `addDirect` is also tried first
// for thesis/holding so a future direct voice edge (if the data model ever
// grows one) is picked up automatically without changing this function.
function collectVoiceEdges(
  entityId: string,
  graph: EngineGraph,
): Array<{ voice: Voice; sign: 'positive' | 'negative' | 'neutral' }> {
  const entity = graph.nodes.get(entityId)
  if (!entity) return []

  const results: Array<{ voice: Voice; sign: 'positive' | 'negative' | 'neutral' }> = []
  const seen = new Set<string>()

  const addDirect = (id: string) => {
    for (const n of getNeighbors(graph, id)) {
      if (n.entity.type !== 'voice' || seen.has(n.entity.id)) continue
      seen.add(n.entity.id)
      results.push({ voice: n.entity as Voice, sign: n.edge.sign })
    }
  }

  if (entity.type === 'theme') {
    addDirect(entityId)
  } else if (entity.type === 'thesis' || entity.type === 'holding') {
    addDirect(entityId)
    for (const n of getNeighbors(graph, entityId)) {
      if (n.entity.type === 'theme') addDirect(n.entity.id)
    }
  }

  return results
}

export function buildChorus(entityId: string, graph: EngineGraph): ChorusEntry[] {
  const voiceEdges = collectVoiceEdges(entityId, graph)
  const sorted = [...voiceEdges].sort(
    (a, b) => new Date(a.voice.ts).getTime() - new Date(b.voice.ts).getTime(),
  )
  return sorted.map((ve, i) => ({
    voice: ve.voice,
    stance: edgeSignToStance(ve.sign),
    sequenceRank: i,
  }))
}
