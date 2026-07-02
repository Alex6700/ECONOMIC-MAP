import type { EngineGraph, GraphEntity, GraphEdge, RenderGraph, RenderNode, RenderLink, DistanceAxis } from './types'
import type { GraphMetrics } from './metrics'
import { holdings, themes, theses, voices, edges } from '@/lib/data/seed'

// ─── Build the in-memory graph ────────────────────────────────────────────────

export function buildGraph(): EngineGraph {
  const nodes = new Map<string, GraphEntity>()
  const edgesBySource = new Map<string, GraphEdge[]>()
  const edgesByTarget = new Map<string, GraphEdge[]>()

  for (const h of holdings) nodes.set(h.id, h)
  for (const t of themes)   nodes.set(t.id, t)
  for (const th of theses)  nodes.set(th.id, th)
  for (const v of voices)   nodes.set(v.id, v)

  for (const e of edges) {
    if (!edgesBySource.has(e.source)) edgesBySource.set(e.source, [])
    if (!edgesByTarget.has(e.target)) edgesByTarget.set(e.target, [])
    edgesBySource.get(e.source)!.push(e)
    edgesByTarget.get(e.target)!.push(e)
  }

  return { nodes, edges, edgesBySource, edgesByTarget }
}

// ─── Build the render-ready graph (for react-force-graph) ────────────────────

export function buildRenderGraph(graph: EngineGraph, metrics?: GraphMetrics): RenderGraph {
  const nodes: RenderNode[] = []
  const links: RenderLink[] = []

  for (const [id, entity] of graph.nodes) {
    nodes.push({
      id,
      label: getLabel(entity),
      type: entity.type === 'holding' ? 'holding' : entity.type,
      impact: entity.impact,
      entity,
    })
  }

  for (const e of graph.edges) {
    if (!graph.nodes.has(e.source) || !graph.nodes.has(e.target)) continue
    links.push({
      source: e.source,
      target: e.target,
      strength: e.strength,
      confident: e.confident,
      axis: e.axis,
      mechanismText: e.mechanismText,
      sign: e.sign,
    })
  }

  // Inject synthetic holding-affinity edges (Jaccard ≥ 0.35 only)
  // Holdings are pinned so these don't affect layout — they're purely visual.
  if (metrics) {
    const seen = new Set<string>()
    for (const [aId, bMap] of metrics.holdingAffinity) {
      for (const [bId, sim] of bMap) {
        if (sim < 0.35) continue
        const key = aId < bId ? `${aId}|${bId}` : `${bId}|${aId}`
        if (seen.has(key)) continue
        seen.add(key)
        links.push({
          source: aId,
          target: bId,
          strength: sim,
          confident: false,
          axis: 'semantic',
          mechanismText: `Thematic affinity — ${Math.round(sim * 100)}% shared themes`,
          sign: 'neutral',
          kind: 'affinity',
        })
      }
    }
  }

  return { nodes, links }
}

function getLabel(entity: GraphEntity): string {
  switch (entity.type) {
    case 'holding': return entity.ticker
    case 'theme':   return entity.label
    case 'thesis':  return entity.title
    case 'voice':   return entity.speaker
  }
}

// ─── Subgraph traversal (per-axis, non-transitive) ───────────────────────────

export function getConnectedSubgraph(
  graph: EngineGraph,
  nodeId: string,
  axis: DistanceAxis | 'all' = 'all',
  depth = 3,
): Set<string> {
  const visited = new Set<string>([nodeId])
  const queue: Array<{ id: string; d: number }> = [{ id: nodeId, d: 0 }]

  while (queue.length > 0) {
    const { id, d } = queue.shift()!
    if (d >= depth) continue

    const outEdges = graph.edgesBySource.get(id) ?? []
    const inEdges  = graph.edgesByTarget.get(id) ?? []

    for (const e of [...outEdges, ...inEdges]) {
      if (axis !== 'all' && e.axis !== axis) continue
      const neighbor = e.source === id ? e.target : e.source
      if (!visited.has(neighbor)) {
        visited.add(neighbor)
        queue.push({ id: neighbor, d: d + 1 })
      }
    }
  }

  return visited
}

// ─── Get edges between a set of nodes ────────────────────────────────────────

export function getEdgesForNodes(graph: EngineGraph, nodeIds: Set<string>): GraphEdge[] {
  return graph.edges.filter(e => nodeIds.has(e.source) && nodeIds.has(e.target))
}

// ─── Get direct neighbors with mechanism text ────────────────────────────────

export interface NeighborInfo {
  nodeId: string
  entity: GraphEntity
  edge: GraphEdge
  direction: 'outgoing' | 'incoming'
}

export function getNeighbors(graph: EngineGraph, nodeId: string): NeighborInfo[] {
  const results: NeighborInfo[] = []

  for (const e of graph.edgesBySource.get(nodeId) ?? []) {
    const entity = graph.nodes.get(e.target)
    if (entity) results.push({ nodeId: e.target, entity, edge: e, direction: 'outgoing' })
  }
  for (const e of graph.edgesByTarget.get(nodeId) ?? []) {
    const entity = graph.nodes.get(e.source)
    if (entity) results.push({ nodeId: e.source, entity, edge: e, direction: 'incoming' })
  }

  return results.sort((a, b) => b.edge.strength - a.edge.strength)
}

// ─── Portfolio holdings subgraph ─────────────────────────────────────────────

export function getPortfolioSubgraph(graph: EngineGraph): Set<string> {
  const portfolioNodes = [...graph.nodes.values()]
    .filter(e => e.type === 'holding')
    .map(e => e.id)

  const result = new Set<string>(portfolioNodes)
  for (const id of portfolioNodes) {
    for (const connected of getConnectedSubgraph(graph, id, 'all', 2)) {
      result.add(connected)
    }
  }
  return result
}
