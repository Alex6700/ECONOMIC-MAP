// ─── Map v2 deterministic layout engine (V2_SPEC.md §4.2) ─────────────────────
//
// Three fixed layout modes, one per semantic zoom level. Every exported
// function here is a PURE function of (graph, groupingKey | regionId | nodeId)
// -> positions: no randomness, no iterative physics, no reliance on mutable
// external state. Calling any of these twice with identical input must produce
// byte-identical output — verified separately via JSON.stringify comparison
// (see the Phase 3 verification notes).
//
// This module deliberately does NOT import anything from
// `components/EconomicMap.tsx` (Orbit — untouched per spec). The angle-slot
// idea below is conceptually similar to Orbit's SECTOR_ANGLES/sectorAngleFor
// (evenly spaced angle per node), but it's written fresh here as closed-form
// trigonometry with zero d3-force involvement — positions are computed once,
// not seeded into a simulation.

import type { EngineGraph, Theme, Instrument } from './types'
import { getNeighbors } from './graph'
import { themeIntensity } from './distance'

// ─── Territory grouping keys (spec §4.3) ──────────────────────────────────────

export type TerritoryGroupingKey = 'sector' | 'geography' | 'themeCluster' | 'valueChain'

// ─── Value chain stage mapping — judgment call, documented per spec §4.3 ──────
//
// Four discrete stages instead of Orbit's continuous VALUECHAIN_Y. Mapping
// choices, sector by sector, based on the 11 sectors present in lib/data/seed.ts:
//
//   Upstream    — raw material / energy extraction: the inputs everything else
//                 is built from.        → Mining, Commodities, Energy
//   Midstream   — processing, fabrication, physical infrastructure, and
//                 logistics that sit between raw inputs and the end market.
//                     → Semiconductors (chip fabrication feeds downstream
//                       electronics/AI products), Industrials (heavy
//                       equipment / physical build-out), Utilities (power
//                       generation + transmission infrastructure), Shipping
//                       (moves goods from production to market)
//   Downstream  — consumer- or end-market-facing sectors, the finished good
//                 or service itself. → Technology, Healthcare, Luxury
//   Financials  — kept as its own stage rather than force-fit into the
//                 physical chain — it finances and prices all of the above
//                 rather than sitting inside the chain itself. → Financials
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

const VALUE_CHAIN_STAGE_ORDER: ValueChainStage[] = ['Upstream', 'Midstream', 'Downstream', 'Financials']

// ─── Shared region-membership resolution ──────────────────────────────────────
//
// Level 1 (territoryLayout) and Level 2 (clusterLayout) must agree on exactly
// which holdings/themes belong to a given region — this is the single source
// of truth both read from, so drilling into a region always shows the same
// members implied by the parent territory's aggregate stat.

interface RegionDef {
  id: string
  label: string
  holdingIds: string[]
  themeIds: string[]
}

// Walks Theme.parentId up to the root. `Theme.parentId === null` (or a theme
// with no resolvable parent) is its own top-level cluster.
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

// Themes directly (1-hop) connected to a holding — used to attribute theme
// membership to whichever region the holding lands in for sector/geography/
// valueChain groupings (themeCluster grouping works the other way around).
function connectedThemeIdsOf(graph: EngineGraph, holdingId: string): string[] {
  const result: string[] = []
  for (const n of getNeighbors(graph, holdingId)) {
    if (n.entity.type === 'theme') result.push(n.entity.id)
  }
  return result
}

function buildRegionDefs(graph: EngineGraph, groupingKey: TerritoryGroupingKey): RegionDef[] {
  const holdings = [...graph.nodes.values()].filter((e): e is Instrument => e.type === 'holding')
  const themesById = new Map<string, Theme>()
  for (const e of graph.nodes.values()) if (e.type === 'theme') themesById.set(e.id, e)

  if (groupingKey === 'themeCluster') {
    // Regions ARE the top-level theme clusters themselves. Order = first
    // appearance while iterating graph.nodes, which mirrors seed.ts's
    // declaration order (Map preserves insertion order) — deterministic.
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

  // sector / geography / valueChain: holdings define membership directly,
  // themes are attributed by 1-hop connection from member holdings.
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

// ─── Level 1 — Territory ───────────────────────────────────────────────────────

export interface TerritoryRegion {
  id: string
  label: string
  x: number
  y: number
  radius: number
  companyCount: number
  /** Σ Theme.consensusShift across member themes, rounded — the aggregate stat. */
  netConsensus: number
  memberHoldingIds: string[]
  memberThemeIds: string[]
}

const REGION_BASE_RADIUS = 60
const REGION_INTENSITY_SCALE = 90
const REGION_MARGIN = 28

// Deterministic non-overlapping ring layout: place the N region centers evenly
// around a circle whose radius is exactly large enough that every adjacent
// pair's circles (given their own radii) don't touch. For N points evenly
// spaced on a circle of radius R, the chord distance between adjacent points
// is 2R·sin(π/N); solving for the minimum R that keeps every adjacent pair
// apart by (r_i + r_j + margin) gives a closed-form, zero-iteration packing —
// no physics, no randomness.
export function territoryLayout(graph: EngineGraph, groupingKey: TerritoryGroupingKey): TerritoryRegion[] {
  const defs = buildRegionDefs(graph, groupingKey)
  const themesById = new Map<string, Theme>()
  for (const e of graph.nodes.values()) if (e.type === 'theme') themesById.set(e.id, e)

  const sized = defs.map(def => {
    const intensitySum = def.themeIds.reduce((sum, tid) => {
      const t = themesById.get(tid)
      return t ? sum + Math.abs(themeIntensity(t)) : sum
    }, 0)
    const netConsensus = Math.round(
      def.themeIds.reduce((sum, tid) => sum + (themesById.get(tid)?.consensusShift ?? 0), 0),
    )
    return {
      id: def.id,
      label: def.label,
      radius: REGION_BASE_RADIUS + intensitySum * REGION_INTENSITY_SCALE,
      companyCount: def.holdingIds.length,
      netConsensus,
      memberHoldingIds: def.holdingIds,
      memberThemeIds: def.themeIds,
    }
  })

  const n = sized.length
  if (n === 0) return []
  if (n === 1) return [{ ...sized[0], x: 0, y: 0 }]

  const angleStep = (2 * Math.PI) / n
  let ringRadius = 0
  for (let i = 0; i < n; i++) {
    const a = sized[i]
    const b = sized[(i + 1) % n]
    const neededChord = a.radius + b.radius + REGION_MARGIN
    const candidateR = neededChord / (2 * Math.sin(angleStep / 2))
    if (candidateR > ringRadius) ringRadius = candidateR
  }

  return sized.map((r, i) => {
    const angle = -Math.PI / 2 + i * angleStep
    return { ...r, x: Math.cos(angle) * ringRadius, y: Math.sin(angle) * ringRadius }
  })
}

// ─── Level 2 — Cluster ─────────────────────────────────────────────────────────

export interface ClusterLayoutNode {
  id: string
  type: 'theme' | 'holding'
  x: number
  y: number
}

const CLUSTER_THEME_RING_BASE = 90
const CLUSTER_HOLDING_RING_BASE = 210
// Minimum arc-length (px) between adjacent node centers on a ring — chosen so
// labels don't overlap at 1440px per Phase 3 acceptance criteria.
const CLUSTER_MIN_ARC_SPACING = 74

function ringRadiusFor(count: number, base: number): number {
  if (count <= 1) return base
  const circumferenceNeeded = count * CLUSTER_MIN_ARC_SPACING
  const radiusForSpacing = circumferenceNeeded / (2 * Math.PI)
  return Math.max(base, radiusForSpacing)
}

// Given a selected Level 1 region, lays out its member themes (inner ring) and
// connected holdings (outer ring) on a fixed radial grid — angle slots are
// computed once from node count, not simulated.
export function clusterLayout(
  graph: EngineGraph,
  regionId: string,
  groupingKey: TerritoryGroupingKey,
): ClusterLayoutNode[] {
  const defs = buildRegionDefs(graph, groupingKey)
  const def = defs.find(d => d.id === regionId)
  if (!def) return []

  // Sorted for determinism independent of Map/array iteration order.
  const themeIds = [...def.themeIds].sort()
  const holdingIds = [...def.holdingIds].sort()

  const themeRing = ringRadiusFor(themeIds.length, CLUSTER_THEME_RING_BASE)
  const holdingRing = ringRadiusFor(holdingIds.length, CLUSTER_HOLDING_RING_BASE)

  const nodes: ClusterLayoutNode[] = []
  themeIds.forEach((id, i) => {
    const angle = -Math.PI / 2 + (i / themeIds.length) * 2 * Math.PI
    nodes.push({ id, type: 'theme', x: Math.cos(angle) * themeRing, y: Math.sin(angle) * themeRing })
  })
  holdingIds.forEach((id, i) => {
    const angle = -Math.PI / 2 + (i / holdingIds.length) * 2 * Math.PI
    nodes.push({ id, type: 'holding', x: Math.cos(angle) * holdingRing, y: Math.sin(angle) * holdingRing })
  })
  return nodes
}

// ─── Level 3 — Entity ──────────────────────────────────────────────────────────

export interface EntityLayoutNode {
  id: string
  x: number
  y: number
}

const ENTITY_NEIGHBOR_RADIUS = 190

// Centers the selected node at the origin with its direct neighbors (via
// getNeighbors) arranged radially around it at fixed angle slots. Neighbors
// are de-duplicated and sorted by edge strength (desc) with nodeId as a
// tiebreaker so output never depends on Map/array iteration order.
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
