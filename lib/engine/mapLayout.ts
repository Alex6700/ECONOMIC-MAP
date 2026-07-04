// ─── Map terrain layout helpers ──────────────────────────────────────────────
//
// Pure functions. No randomness, no iteration, byte-identical output on repeat
// calls. Used by terrain views (ThemeCluster, Sector, Geography, ValueChain,
// Explore) and reused verbatim by Explore's deepest zoom level (entityLayout).

import type { EngineGraph, Theme, Instrument } from './types'
import { getNeighbors } from './graph'
import { themeIntensity } from './distance'

// ─── Territory grouping keys ──────────────────────────────────────────────────

export type TerritoryGroupingKey = 'sector' | 'geography' | 'themeCluster' | 'valueChain'

// ─── Value chain stage mapping ────────────────────────────────────────────────
//
// Upstream    — raw material/energy extraction: Mining, Commodities, Energy
// Midstream   — processing, fabrication, physical infra, logistics:
//               Semiconductors, Industrials, Utilities, Shipping
// Downstream  — consumer/end-market: Technology, Healthcare, Luxury
// Financials  — finances + prices all of the above; kept as its own stage

export type ValueChainStage = 'Upstream' | 'Midstream' | 'Downstream' | 'Financials'

export const SECTOR_TO_STAGE: Record<string, ValueChainStage> = {
  Mining: 'Upstream',
  Commodities: 'Upstream',
  Energy: 'Upstream',
  Semiconductors: 'Midstream',
  Industrials: 'Midstream',
  Utilities: 'Midstream',
  Shipping: 'Midstream',
  Technology: 'Downstream',
  Healthcare: 'Downstream',
  Luxury: 'Downstream',
  Financials: 'Financials',
}

export const VALUE_CHAIN_STAGE_ORDER: ValueChainStage[] = ['Upstream', 'Midstream', 'Downstream', 'Financials']

// ─── Shared region-membership resolution ──────────────────────────────────────

export interface RegionDef {
  id: string
  label: string
  holdingIds: string[]
  themeIds: string[]
}

// Walks Theme.parentId up to the root cluster.
function topAncestorId(theme: Theme, themesById: Map<string, Theme>): string {
  let cur: Theme = theme
  const visited = new Set<string>()
  while (cur.parentId && !visited.has(cur.id)) {
    visited.add(cur.id)
    const parent = themesById.get(cur.parentId)
    if (!parent) break
    cur = parent
  }
  return cur.id
}

export { topAncestorId }

function connectedThemeIdsOf(graph: EngineGraph, holdingId: string): string[] {
  const result: string[] = []
  for (const n of getNeighbors(graph, holdingId)) {
    if (n.entity.type === 'theme') result.push(n.entity.id)
  }
  return result
}

export function buildRegionDefs(graph: EngineGraph, groupingKey: TerritoryGroupingKey): RegionDef[] {
  const holdings = [...graph.nodes.values()].filter((e): e is Instrument => e.type === 'holding')
  const themesById = new Map<string, Theme>()
  for (const e of graph.nodes.values()) if (e.type === 'theme') themesById.set(e.id, e)

  if (groupingKey === 'themeCluster') {
    const order: string[] = []
    const themeIdsByCluster = new Map<string, string[]>()
    for (const e of graph.nodes.values()) {
      if (e.type !== 'theme') continue
      const top = topAncestorId(e, themesById)
      if (!themeIdsByCluster.has(top)) {
        themeIdsByCluster.set(top, [])
        order.push(top)
      }
      themeIdsByCluster.get(top)!.push(e.id)
    }
    return order.map(clusterId => {
      const themeIds = themeIdsByCluster.get(clusterId)!
      const themeIdSet = new Set(themeIds)
      const holdingIds = holdings
        .filter(h => connectedThemeIdsOf(graph, h.id).some(tid => themeIdSet.has(tid)))
        .map(h => h.id)
      return {
        id: clusterId,
        label: themesById.get(clusterId)?.label ?? clusterId,
        holdingIds,
        themeIds,
      }
    })
  }

  const keyFor = (h: Instrument): string => {
    if (groupingKey === 'sector') return h.sector
    if (groupingKey === 'geography') return h.geography
    return SECTOR_TO_STAGE[h.sector] ?? 'Midstream'
  }

  const order: string[] = groupingKey === 'valueChain' ? [...VALUE_CHAIN_STAGE_ORDER] : []
  const holdingIdsByKey = new Map<string, string[]>()
  for (const h of holdings) {
    const key = keyFor(h)
    if (!holdingIdsByKey.has(key)) {
      holdingIdsByKey.set(key, [])
      if (groupingKey !== 'valueChain') order.push(key)
    }
    holdingIdsByKey.get(key)!.push(h.id)
  }

  return order
    .filter(key => holdingIdsByKey.has(key))
    .map(key => {
      const holdingIds = holdingIdsByKey.get(key)!
      const themeIdSet = new Set<string>()
      for (const hid of holdingIds) for (const tid of connectedThemeIdsOf(graph, hid)) themeIdSet.add(tid)
      return { id: key, label: key, holdingIds, themeIds: [...themeIdSet] }
    })
}

// ─── Entity layout (Level 3 / Explore deepest zoom) ───────────────────────────

export interface EntityLayoutNode {
  id: string
  x: number
  y: number
}

const ENTITY_NEIGHBOR_RADIUS = 190

export function entityLayout(graph: EngineGraph, nodeId: string): EntityLayoutNode[] {
  if (!graph.nodes.has(nodeId)) return []

  const seen = new Set<string>([nodeId])
  const ordered = getNeighbors(graph, nodeId)
    .filter(n => {
      if (seen.has(n.nodeId)) return false
      seen.add(n.nodeId)
      return true
    })
    .sort((a, b) => b.edge.strength - a.edge.strength || a.nodeId.localeCompare(b.nodeId))

  const nodes: EntityLayoutNode[] = [{ id: nodeId, x: 0, y: 0 }]
  const n = ordered.length
  ordered.forEach((nb, i) => {
    const angle = -Math.PI / 2 + (i / n) * 2 * Math.PI
    nodes.push({ id: nb.nodeId, x: Math.cos(angle) * ENTITY_NEIGHBOR_RADIUS, y: Math.sin(angle) * ENTITY_NEIGHBOR_RADIUS })
  })
  return nodes
}
