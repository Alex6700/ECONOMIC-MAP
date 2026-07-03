'use client'

// ─── MapCanvas (V2_SPEC.md §4.2) ───────────────────────────────────────────────
//
// Renders the three deterministic semantic-zoom levels computed by
// lib/engine/mapLayout.ts. Unlike Orbit (components/EconomicMap.tsx), node
// positions are NEVER simulated — every node's fx/fy is set from the current
// level's layout output before each render, and the underlying d3 force
// simulation is stripped entirely so react-force-graph-2d never moves a node
// on its own. Level transitions are click-driven, not derived from continuous
// zoom, per spec §4.2's "no physics, no randomness" requirement.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useMapStore } from '@/lib/store'
import { buildGraph, getNeighbors } from '@/lib/engine/graph'
import { territoryLayout, clusterLayout, entityLayout } from '@/lib/engine/mapLayout'
import { holdingRadius, themeRadius } from '@/lib/engine/distance'
import EvidenceDrilldown from '@/components/shared/EvidenceDrilldown'
import type { Instrument, Theme, EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'

const ForceGraph2D = dynamic(() => import('react-force-graph-2d'), { ssr: false })

const BG = '#050512'
const NODE_COLORS: Record<string, string> = {
  holding: '#f59e0b',
  theme: '#60a5fa',
  thesis: '#a78bfa',
  voice: '#fb923c',
}

interface CanvasNode {
  id: string
  kind: 'region' | 'theme' | 'holding' | 'centered' | 'neighbor'
  label: string
  x: number
  y: number
  r: number
  color: string
  subtitle?: string
  entityType?: string
}

export default function MapCanvas() {
  const fgRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 })
  const forcesStripped = useRef(false)

  const {
    mapZoomLevel, setMapZoomLevel,
    mapTerritoryMode,
    mapSelectedRegionId, setMapSelectedRegionId,
    selectedNodeId, selectNode,
    mapEvidenceOpen, setMapEvidenceOpen,
    graphMetrics,
  } = useMapStore()

  const graph = useMemo(() => buildGraph(), [])

  // resize observer
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      setDimensions({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    ro.observe(el)
    setDimensions({ width: el.clientWidth, height: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  // ── Build the current level's canvas nodes (deterministic, no physics) ─────
  const canvasNodes: CanvasNode[] = useMemo(() => {
    if (mapZoomLevel === 1) {
      return territoryLayout(graph, mapTerritoryMode).map(r => ({
        id: r.id,
        kind: 'region' as const,
        label: r.label,
        x: r.x,
        y: r.y,
        r: r.radius,
        color: '#60a5fa',
        subtitle: `${r.companyCount} companies · ${r.netConsensus >= 0 ? '+' : ''}${r.netConsensus} consensus`,
      }))
    }

    if (mapZoomLevel === 2 && mapSelectedRegionId) {
      const nodes = clusterLayout(graph, mapSelectedRegionId, mapTerritoryMode)
      return nodes.map(n => {
        const entity = graph.nodes.get(n.id)
        if (n.type === 'theme' && entity?.type === 'theme') {
          const pw = graphMetrics ? (graphMetrics.portfolioWeight.get(n.id) ?? 0) / graphMetrics.portfolioWeightMax : 0
          return {
            id: n.id, kind: 'theme' as const, label: (entity as Theme).label,
            x: n.x, y: n.y, r: themeRadius(entity as Theme, pw), color: NODE_COLORS.theme, entityType: 'theme',
          }
        }
        if (n.type === 'holding' && entity?.type === 'holding') {
          const inst = entity as Instrument
          return {
            id: n.id, kind: 'holding' as const, label: inst.ticker,
            x: n.x, y: n.y, r: holdingRadius(inst.marketCap ?? 50), color: NODE_COLORS.holding, entityType: 'holding',
          }
        }
        return { id: n.id, kind: 'theme' as const, label: n.id, x: n.x, y: n.y, r: 10, color: '#888' }
      })
    }

    if (mapZoomLevel === 3 && selectedNodeId) {
      const nodes = entityLayout(graph, selectedNodeId)
      return nodes.map(n => {
        const entity = graph.nodes.get(n.id)
        const isCenter = n.id === selectedNodeId
        const entityType = entity?.type ?? 'theme'
        const label =
          entity?.type === 'holding' ? entity.ticker :
          entity?.type === 'theme' ? entity.label :
          entity?.type === 'thesis' ? entity.title :
          entity?.type === 'voice' ? entity.speaker : n.id
        return {
          id: n.id,
          kind: isCenter ? ('centered' as const) : ('neighbor' as const),
          label,
          x: n.x, y: n.y,
          r: isCenter ? 26 : 14,
          color: NODE_COLORS[entityType] ?? '#888',
          entityType,
        }
      })
    }

    return []
  }, [graph, mapZoomLevel, mapTerritoryMode, mapSelectedRegionId, selectedNodeId, graphMetrics])

  const canvasLinks = useMemo(() => {
    if (mapZoomLevel !== 3 || !selectedNodeId) return []
    return canvasNodes
      .filter(n => n.kind === 'neighbor')
      .map(n => ({ source: selectedNodeId, target: n.id }))
  }, [mapZoomLevel, selectedNodeId, canvasNodes])

  // fx/fy are set immutably at construction time (not mutated post-hoc in an
  // effect) — every node is pinned to the deterministic layout position from
  // the moment it exists, so there is never a frame where physics could nudge
  // it, and no memoized value is ever mutated after being handed to a hook.
  const graphData = useMemo(() => ({
    nodes: canvasNodes.map(n => ({ ...n, fx: n.x, fy: n.y })),
    links: canvasLinks,
  }), [canvasNodes, canvasLinks])

  // Strip the underlying d3 force simulation entirely on mount — belt and
  // braces alongside warmupTicks={0}/cooldownTicks={0} below, so nothing in
  // react-force-graph-2d's default force set (charge/link/center) can ever
  // move a pinned node even transiently.
  useEffect(() => {
    const fg = fgRef.current
    if (!fg || forcesStripped.current) return
    forcesStripped.current = true
    fg.d3Force('charge', null)
    fg.d3Force('link', null)
    fg.d3Force('center', null)
  }, [graphData])

  // Since warmupTicks/cooldownTicks are 0, the camera never gets a natural
  // "simulation settled" moment to fit itself to the (fully deterministic)
  // node extent. Two distinct races, both handled below:
  // 1. On first mount, ForceGraph2D (dynamic(..., { ssr: false })) may not
  //    have attached fgRef.current yet — poll for its existence.
  // 2. On every subsequent level/region change, fgRef.current already exists
  //    (it never becomes null again after first mount), so a pure existence
  //    check resolves instantly — before the library has internally
  //    recalculated bounds for the graphData it was just handed a moment
  //    earlier. A fixed settle delay AFTER existence is confirmed covers
  //    this on every call, not just the first.
  useEffect(() => {
    if (graphData.nodes.length === 0) return
    let cancelled = false
    let attempts = 0
    const waitForRef = () => {
      if (cancelled) return
      const fg = fgRef.current
      if (fg && typeof fg.zoomToFit === 'function') {
        setTimeout(() => { if (!cancelled) fg.zoomToFit(0, 70) }, 300)
        return
      }
      if (++attempts < 40) setTimeout(waitForRef, 50) // up to ~2s for first mount
    }
    const t = setTimeout(waitForRef, 30)
    return () => { cancelled = true; clearTimeout(t) }
  }, [graphData])

  const handleNodeClick = useCallback((node: any) => {
    if (mapZoomLevel === 1) {
      setMapSelectedRegionId(node.id)
      setMapZoomLevel(2)
      if (fgRef.current) { fgRef.current.centerAt(node.x, node.y, 500); fgRef.current.zoom(1.6, 500) }
      return
    }
    if (mapZoomLevel === 2) {
      const entity = graph.nodes.get(node.id)
      if (entity) {
        const neighbors = getNeighbors(graph, node.id)
        selectNode(node.id, entity, neighbors)
        setMapZoomLevel(3)
        if (fgRef.current) { fgRef.current.centerAt(node.x, node.y, 500); fgRef.current.zoom(2.2, 500) }
      }
      return
    }
    if (mapZoomLevel === 3 && node.kind === 'neighbor') {
      const entity = graph.nodes.get(node.id)
      if (entity) {
        const neighbors = getNeighbors(graph, node.id)
        selectNode(node.id, entity, neighbors)
        setMapEvidenceOpen(false)
      }
    }
  }, [mapZoomLevel, graph, selectNode, setMapSelectedRegionId, setMapZoomLevel, setMapEvidenceOpen])

  const handleBack = useCallback(() => {
    if (mapZoomLevel === 3) { setMapZoomLevel(2); setMapEvidenceOpen(false); return }
    if (mapZoomLevel === 2) { setMapZoomLevel(1); setMapSelectedRegionId(null) }
  }, [mapZoomLevel, setMapZoomLevel, setMapSelectedRegionId, setMapEvidenceOpen])

  const nodeCanvasObject = useCallback((node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
    const n = node as CanvasNode & { x: number; y: number }
    const x = n.x, y = n.y

    ctx.beginPath()
    ctx.arc(x, y, n.r, 0, Math.PI * 2)
    ctx.fillStyle = n.color + (n.kind === 'region' ? '22' : '55')
    ctx.fill()
    ctx.strokeStyle = n.color + (n.kind === 'centered' ? 'ff' : '88')
    ctx.lineWidth = n.kind === 'centered' ? 2.5 : n.kind === 'region' ? 1.5 : 1
    ctx.stroke()

    const fontSize = Math.max(9, Math.min(13, n.r * 0.28)) / Math.max(globalScale, 0.6)
    ctx.font = `${n.kind === 'region' ? '700' : '600'} ${fontSize}px Inter, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#e2e8f0'
    ctx.fillText(n.label, x, y - (n.subtitle ? fontSize * 0.6 : 0))

    if (n.subtitle) {
      ctx.font = `500 ${fontSize * 0.75}px Inter, system-ui, sans-serif`
      ctx.fillStyle = '#94a3b8'
      ctx.fillText(n.subtitle, x, y + fontSize * 0.9)
    }
  }, [])

  const linkColor = useCallback(() => '#334155', [])

  return (
    <div ref={containerRef} className="map-v2-canvas-container">
      {dimensions.width > 0 && (
        <ForceGraph2D
          ref={fgRef}
          graphData={graphData as any}
          width={dimensions.width}
          height={dimensions.height}
          backgroundColor={BG}
          nodeCanvasObject={nodeCanvasObject}
          nodeCanvasObjectMode={() => 'replace'}
          linkColor={linkColor}
          onNodeClick={handleNodeClick as any}
          nodeRelSize={1}
          enableNodeDrag={false}
          warmupTicks={0}
          cooldownTicks={0}
          d3AlphaDecay={1}
          d3VelocityDecay={1}
          nodeId="id"
        />
      )}

      {mapZoomLevel > 1 && (
        <button className="map-v2-back-btn" onClick={handleBack}>
          ← Back
        </button>
      )}

      {mapZoomLevel === 3 && selectedNodeId && (
        <div className="map-v2-entity-actions">
          <button className="map-v2-evidence-btn" onClick={() => setMapEvidenceOpen(!mapEvidenceOpen)}>
            {mapEvidenceOpen ? 'Hide evidence' : 'Open evidence'}
          </button>
          <a className="map-v2-threads-link" href={`/threads/${selectedNodeId}`}>
            Open in Threads →
          </a>
        </div>
      )}

      {mapZoomLevel === 3 && mapEvidenceOpen && selectedNodeId && graphMetrics && (
        <div className="map-v2-evidence-dock">
          <MapEvidenceDock nodeId={selectedNodeId} graph={graph} metrics={graphMetrics} onClose={() => setMapEvidenceOpen(false)} />
        </div>
      )}
    </div>
  )
}

function MapEvidenceDock({
  nodeId, graph, metrics, onClose,
}: { nodeId: string; graph: EngineGraph; metrics: GraphMetrics; onClose: () => void }) {
  const entity = graph.nodes.get(nodeId)
  if (!entity || entity.type === 'voice') return null
  return (
    <div className="map-v2-evidence-panel">
      <div className="map-v2-evidence-header">
        <span>Evidence</span>
        <button className="map-v2-evidence-close" onClick={onClose}>✕</button>
      </div>
      <EvidenceDrilldown entityId={nodeId} graph={graph} metrics={metrics} />
    </div>
  )
}
