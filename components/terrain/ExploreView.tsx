'use client'

// Explore view: hierarchical LOD graph.
// Level A: sector blobs (deterministic ring layout — ~15 lines of trig, no imported territory function)
// Level B: holdings within a sector (angle-slot ring packing)
// Level C: one holding's neighborhood (entityLayout — the kept, exported function)
//
// All node positions assigned inside the useMemo that builds the node array.
// fx/fy are NEVER mutated after construction — React Compiler requirement.

import { useMemo, useState, useRef, useCallback } from 'react'
import dynamic from 'next/dynamic'
import type { EngineGraph, Instrument } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { buildRegionDefs, entityLayout } from '@/lib/engine/mapLayout'
import { getNeighbors } from '@/lib/engine/graph'
import EvidenceStrip from '@/components/shared/EvidenceStrip'

const ForceGraph2D = dynamic(() => import('react-force-graph-2d'), { ssr: false })

interface Props {
  graph: EngineGraph
  metrics: GraphMetrics
}

type Level = 'A' | 'B' | 'C'

// Sector blob ring layout — closed-form trig, zero physics
function sectorBlobLayout(sectors: { id: string; radius: number }[]): Map<string, { x: number; y: number }> {
  const n = sectors.length
  if (n === 0) return new Map()
  if (n === 1) return new Map([[sectors[0].id, { x: 0, y: 0 }]])

  const MARGIN = 30
  const angleStep = (2 * Math.PI) / n
  let ringRadius = 0
  for (let i = 0; i < n; i++) {
    const a = sectors[i], b = sectors[(i + 1) % n]
    const needed = a.radius + b.radius + MARGIN
    const candidate = needed / (2 * Math.sin(angleStep / 2))
    if (candidate > ringRadius) ringRadius = candidate
  }
  const positions = new Map<string, { x: number; y: number }>()
  sectors.forEach((s, i) => {
    const angle = -Math.PI / 2 + i * angleStep
    positions.set(s.id, { x: Math.cos(angle) * ringRadius, y: Math.sin(angle) * ringRadius })
  })
  return positions
}

// Holdings ring layout within a sector blob
function holdingSlotLayout(holdingIds: string[], ringR: number): Map<string, { x: number; y: number }> {
  const n = holdingIds.length
  if (n === 0) return new Map()
  const positions = new Map<string, { x: number; y: number }>()
  holdingIds.forEach((id, i) => {
    if (n === 1) { positions.set(id, { x: 0, y: 0 }); return }
    const angle = -Math.PI / 2 + (i / n) * 2 * Math.PI
    positions.set(id, { x: Math.cos(angle) * ringR, y: Math.sin(angle) * ringR })
  })
  return positions
}

export default function ExploreView({ graph, metrics }: Props) {
  const [level, setLevel] = useState<Level>('A')
  const [activeSector, setActiveSector] = useState<string | null>(null)
  const [activeHolding, setActiveHolding] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const fgRef = useRef<any>(null)

  const holdingsById = useMemo(
    () => new Map([...graph.nodes.values()].filter((e): e is Instrument => e.type === 'holding').map(e => [e.id, e])),
    [graph],
  )

  const regions = useMemo(() => buildRegionDefs(graph, 'sector'), [graph])

  // Sector -> sorted holding IDs
  const sectorHoldings = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const r of regions) map.set(r.id, [...r.holdingIds].sort())
    return map
  }, [regions])

  // Level A: sector blobs
  const levelAData = useMemo(() => {
    const sized = regions.map(r => {
      const count = (sectorHoldings.get(r.id) ?? []).length
      return { id: r.id, radius: 30 + count * 8, label: r.id, count }
    })
    const positions = sectorBlobLayout(sized)
    return {
      nodes: sized.map(s => {
        const pos = positions.get(s.id) ?? { x: 0, y: 0 }
        return { id: s.id, label: s.label, count: s.count, radius: s.radius, fx: pos.x, fy: pos.y, nodeType: 'sector' as const }
      }),
      links: [] as any[],
    }
  }, [regions, sectorHoldings])

  // Level B: holdings in a sector
  const levelBData = useMemo(() => {
    if (!activeSector) return { nodes: [] as any[], links: [] as any[] }
    const ids = sectorHoldings.get(activeSector) ?? []
    const RING_R = Math.max(60, ids.length * 20)
    const positions = holdingSlotLayout(ids, RING_R)
    const nodes = ids.map(hid => {
      const h = holdingsById.get(hid)
      const pos = positions.get(hid) ?? { x: 0, y: 0 }
      return {
        id: hid,
        label: h?.ticker ?? hid,
        name: h?.name ?? hid,
        fx: pos.x, fy: pos.y,
        nodeType: 'holding' as const,
      }
    })
    return { nodes, links: [] as any[] }
  }, [activeSector, sectorHoldings, holdingsById])

  // Level C: entity neighborhood
  const levelCData = useMemo(() => {
    if (!activeHolding) return { nodes: [] as any[], links: [] as any[] }
    const layoutNodes = entityLayout(graph, activeHolding)
    const nodes = layoutNodes.map(n => {
      const entity = graph.nodes.get(n.id)
      return {
        id: n.id,
        label: entity?.type === 'holding' ? (entity as Instrument).ticker
               : entity?.type === 'theme' ? entity.label
               : entity?.type === 'voice' ? entity.speaker
               : n.id,
        nodeType: entity?.type ?? 'holding',
        fx: n.x, fy: n.y,
        isCenter: n.id === activeHolding,
      }
    })
    const links = getNeighbors(graph, activeHolding).map(nb => ({
      source: activeHolding,
      target: nb.nodeId,
      strength: nb.edge.strength,
    }))
    return { nodes, links }
  }, [activeHolding, graph])

  const graphData = useMemo(() => {
    if (level === 'A') return levelAData
    if (level === 'B') return levelBData
    return levelCData
  }, [level, levelAData, levelBData, levelCData])

  const handleNodeClick = useCallback((node: any) => {
    if (level === 'A') {
      setActiveSector(node.id)
      setLevel('B')
      setTimeout(() => fgRef.current?.centerAt(0, 0, 400), 50)
    } else if (level === 'B') {
      setActiveHolding(node.id)
      setSelectedId(node.id)
      setLevel('C')
      setTimeout(() => fgRef.current?.centerAt(0, 0, 400), 50)
    } else {
      setSelectedId(prev => prev === node.id ? null : node.id)
    }
  }, [level])

  // Search: jump to Level C for a holding or theme
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return []
    const q = searchQuery.toLowerCase()
    return [...graph.nodes.values()]
      .filter(e => {
        if (e.type === 'holding') return e.ticker.toLowerCase().includes(q) || e.name.toLowerCase().includes(q)
        if (e.type === 'theme') return e.label.toLowerCase().includes(q)
        return false
      })
      .slice(0, 8)
  }, [searchQuery, graph])

  const jumpTo = (id: string) => {
    const e = graph.nodes.get(id)
    if (!e) return
    const sector = e.type === 'holding' ? (e as Instrument).sector : null
    if (sector) setActiveSector(sector)
    setActiveHolding(e.type === 'holding' ? id : null)
    setSelectedId(id)
    setLevel(e.type === 'holding' ? 'C' : 'C')
    setSearchQuery('')
    setTimeout(() => fgRef.current?.centerAt(0, 0, 400), 50)
  }

  const breadcrumb = level === 'A' ? 'All sectors'
    : level === 'B' ? activeSector ?? ''
    : `${activeSector} / ${holdingsById.get(activeHolding ?? '')?.ticker ?? activeHolding}`

  return (
    <div className="terrain-view terrain-explore">
      <div className="terrain-explore-controls">
        <div className="terrain-explore-breadcrumb">
          {level !== 'A' && (
            <button
              type="button"
              className="terrain-explore-back"
              onClick={() => {
                if (level === 'C') { setLevel('B'); setSelectedId(null) }
                else { setLevel('A'); setActiveSector(null); setSelectedId(null) }
              }}
            >
              ← Back
            </button>
          )}
          <span className="terrain-explore-level">{breadcrumb}</span>
        </div>
        <div className="terrain-explore-search">
          <input
            type="text"
            placeholder="Search ticker, name, or theme…"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="terrain-search-input"
          />
          {searchResults.length > 0 && (
            <div className="terrain-search-results">
              {searchResults.map(e => (
                <button
                  key={e.id}
                  type="button"
                  className="terrain-search-result"
                  onClick={() => jumpTo(e.id)}
                >
                  {e.type === 'holding' ? `${(e as Instrument).ticker} — ${(e as Instrument).name}` : e.type === 'theme' ? e.label : e.type === 'thesis' ? e.title : e.id}
                  <span className="terrain-search-type">{e.type}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="terrain-explore-canvas">
        <ForceGraph2D
          ref={fgRef}
          graphData={graphData}
          width={960}
          height={500}
          warmupTicks={0}
          cooldownTicks={0}
          nodeLabel={(node: any) => node.label ?? node.id}
          nodeRelSize={6}
          nodeVal={(node: any) => node.radius ?? (node.isCenter ? 12 : 4)}
          nodeColor={(node: any) => {
            if (node.nodeType === 'sector') return 'rgba(96,165,250,0.6)'
            if (node.isCenter) return 'var(--accent-blue)'
            if (node.nodeType === 'theme') return 'rgba(167,139,250,0.7)'
            if (node.nodeType === 'voice') return 'rgba(52,211,153,0.7)'
            return 'rgba(148,163,184,0.8)'
          }}
          linkColor={() => 'rgba(148,163,184,0.3)'}
          linkWidth={(link: any) => Math.max(1, (link.strength ?? 0.5) * 2)}
          onNodeClick={handleNodeClick}
          nodeCanvasObject={(node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
            const r = node.radius ? Math.sqrt(node.radius) * 3 : (node.isCenter ? 10 : 6)
            const x = node.x ?? 0, y = node.y ?? 0

            // Node circle
            ctx.beginPath()
            ctx.arc(x, y, r, 0, 2 * Math.PI)
            ctx.fillStyle = node.nodeType === 'sector' ? 'rgba(96,165,250,0.25)'
              : node.isCenter ? 'rgba(96,165,250,0.4)'
              : node.nodeType === 'theme' ? 'rgba(167,139,250,0.25)'
              : 'rgba(100,116,139,0.3)'
            ctx.fill()
            ctx.strokeStyle = node.nodeType === 'sector' ? '#60a5fa'
              : node.isCenter ? '#60a5fa'
              : node.nodeType === 'theme' ? '#a78bfa'
              : '#64748b'
            ctx.lineWidth = 1
            ctx.stroke()

            // Label
            if (globalScale >= 0.5 || node.nodeType === 'sector') {
              const fontSize = Math.max(10 / globalScale, 10)
              ctx.font = `${node.isCenter ? '600 ' : ''}${fontSize}px sans-serif`
              ctx.fillStyle = 'var(--text-primary)'
              ctx.textAlign = 'center'
              ctx.textBaseline = 'middle'
              const label = node.label ?? node.id
              ctx.fillText(label.length > 16 ? label.slice(0, 14) + '…' : label, x, y + r + fontSize * 0.7)

              if (node.nodeType === 'sector' && node.count) {
                ctx.font = `${Math.max(9 / globalScale, 9)}px sans-serif`
                ctx.fillStyle = '#64748b'
                ctx.fillText(`${node.count} co.`, x, y + r + fontSize * 1.8)
              }
            }
          }}
          backgroundColor="transparent"
        />
      </div>

      {selectedId && level === 'C' && (
        <EvidenceStrip
          entityId={selectedId}
          graph={graph}
          metrics={metrics}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  )
}
