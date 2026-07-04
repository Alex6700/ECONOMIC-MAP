'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useMapStore } from '@/lib/store'
import { buildGraph, buildRenderGraph, getConnectedSubgraph, getNeighbors } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import type { GraphMetrics } from '@/lib/engine/metrics'
import type { RenderNode, RenderLink, Instrument, Voice } from '@/lib/engine/types'
import { holdings as allHoldings, thesisValidationSignals } from '@/lib/data/seed'

// react-force-graph must be client-only (uses window)
const ForceGraph2D = dynamic(() => import('react-force-graph-2d'), { ssr: false })

// ─── Visual constants ─────────────────────────────────────────────────────────

const NODE_COLORS: Record<string, string> = {
  holding: '#f59e0b',
  theme:   '#60a5fa',
  thesis:  '#a78bfa',
  voice:   '#fb923c',
  cluster: '#6b7280',
}

const AXIS_COLORS: Record<string, string> = {
  valuechain: '#34d399',
  semantic:   '#818cf8',
  geographic: '#f472b6',
  sector:     '#fbbf24',
  macro:      '#60a5fa',
}

const BG = '#050512'

// ─── Axis reconfiguration targets ────────────────────────────────────────────
// When the user selects a lens, holdings animate toward these positions so the
// map physically reorganises by that dimension instead of just dimming edges.

const SECTOR_POSITIONS: Record<string, { x: number; y: number }> = {
  'Semiconductors': { x:  50, y: -210 },
  'Technology':     { x: 185, y: -105 },
  'Industrials':    { x: 200, y:   45 },
  'Mining':         { x: 110, y:  200 },
  'Commodities':    { x:   0, y:  240 },
  'Shipping':       { x:-155, y:  150 },
  'Energy':         { x:-210, y:   -7 },
  'Utilities':      { x:-180, y: -105 },
  'Healthcare':     { x:-105, y: -200 },
  'Financials':     { x:  85, y: -215 },
  'Luxury':         { x: -70, y:   60 },
}

const GEO_POSITIONS: Record<string, { x: number; y: number }> = {
  'US':      { x:   0, y: -130 },
  'Taiwan':  { x: 200, y:   70 },
  'China':   { x: 165, y:  175 },
  'France':  { x:-135, y:  -65 },
  'Canada':  { x: -65, y: -200 },
  'Denmark': { x:-200, y: -130 },
  'Global':  { x:   0, y:  200 },
}

// Vertical Y position by sector for value-chain lens (upstream → downstream)
const VALUECHAIN_Y: Record<string, number> = {
  'Mining':         -245,
  'Commodities':    -190,
  'Energy':         -140,
  'Semiconductors':  -85,
  'Industrials':     -32,
  'Utilities':        20,
  'Technology':       72,
  'Healthcare':      118,
  'Financials':      177,
  'Shipping':         58,
  'Luxury':          215,
}

// Sector region colors — drawn as translucent blobs behind holdings
const SECTOR_COLORS: Record<string, string> = {
  'Semiconductors': '#8b5cf6',
  'Technology':     '#3b82f6',
  'Industrials':    '#f59e0b',
  'Mining':         '#a8a29e',
  'Utilities':      '#34d399',
  'Energy':         '#f97316',
  'Healthcare':     '#ec4899',
  'Financials':     '#6366f1',
  'Luxury':         '#c084fc',
  'Shipping':       '#22d3ee',
  'Commodities':    '#eab308',
}

// Evenly-distributed sector angles — 11 sectors, 360°/11 ≈ 32.7° apart, clockwise from top.
// Previously Energy and Financials shared the exact same angle (−2π/3), causing overlap.
const _S = (2 * Math.PI) / 11
const _O = -Math.PI / 2
const SECTOR_ANGLES: Record<string, number> = {
  'Semiconductors': _O + _S * 0,   // top          (−90°)
  'Technology':     _O + _S * 1,   // upper-right  (−57°)
  'Luxury':         _O + _S * 2,   // right         (−25°)
  'Industrials':    _O + _S * 3,   // lower-right    (+8°)
  'Shipping':       _O + _S * 4,   // lower-right   (+41°)
  'Mining':         _O + _S * 5,   // lower          (+74°)
  'Commodities':    _O + _S * 6,   // lower-left   (+106°)
  'Energy':         _O + _S * 7,   // left-lower   (+139°)
  'Healthcare':     _O + _S * 8,   // left          (+172°)
  'Utilities':      _O + _S * 9,   // upper-left   (−156°)
  'Financials':     _O + _S * 10,  // upper-left   (−123°)
}

// Node radius.
// Holdings: log(marketCap) — anchors visual hierarchy to real-world size.
// Themes:   blends impact with portfolioWeightNorm — themes that touch your holdings
//           are visually larger than abstract themes with equal signal strength.
// Theses:   blend conviction with evidenceScoreNorm.
// Voices:   pure impact.
function nodeRadius(
  node: { type: string; impact: number; entity: { marketCap?: number } | any },
  portfolioWeightNorm = 0,
  evidenceScoreNorm = 0,
): number {
  if (node.type === 'holding') {
    const mc: number = (node.entity as Instrument).marketCap ?? 50
    return 5 + Math.log10(Math.max(mc, 1)) * 5.0   // CCJ≈12 → AAPL≈23
  }
  if (node.type === 'voice')  return 5 + Math.pow(node.impact, 0.6) * 9
  if (node.type === 'theme')  return 3 + (Math.pow(node.impact, 0.5) * 0.35 + portfolioWeightNorm * 0.65) * 11
  if (node.type === 'thesis') return 5 + (node.impact * 0.5 + evidenceScoreNorm * 0.5) * 11
  return 5 + Math.pow(node.impact, 0.6) * 11
}

// ─── Custom node renderer ─────────────────────────────────────────────────────

function drawNode(
  node: RenderNode,
  ctx: CanvasRenderingContext2D,
  globalScale: number,
  isHighlighted: boolean,
  isSelected: boolean,
  isHovered: boolean,
  highlightActive: boolean,
  now: number,
  metrics: GraphMetrics | null,
) {
  const pwNorm = metrics && node.type === 'theme'
    ? Math.min((metrics.portfolioWeight.get(node.id) ?? 0) / metrics.portfolioWeightMax, 1)
    : 0
  const evNorm = metrics && node.type === 'thesis'
    ? (metrics.evidenceScore.get(node.id) ?? node.impact)
    : node.impact
  const r = nodeRadius(node, pwNorm, evNorm)
  const x = node.x ?? 0
  const y = node.y ?? 0
  // voice nodes use their individual avatar color; everything else uses type color
  const voiceEntity = node.type === 'voice' ? (node.entity as Voice) : null
  const color = voiceEntity?.avatarColor ?? NODE_COLORS[node.type] ?? '#888'
  const entity = node.entity as any

  // hide everything when a highlight is active and this node isn't in it
  const alpha = highlightActive && !isHighlighted ? 0 : 1.0
  ctx.globalAlpha = alpha

  const themeStatus = node.type === 'theme' ? (entity?.status as string) : null

  // 'emerging': slow pulsing dashed ring
  if (themeStatus === 'emerging' && !highlightActive) {
    const pulseT = (Math.sin(now / 900) + 1) / 2
    ctx.beginPath()
    ctx.arc(x, y, r + 4 + pulseT * 4, 0, Math.PI * 2)
    ctx.strokeStyle = color + Math.round(0x55 + pulseT * 0x88).toString(16).padStart(2, '0')
    ctx.lineWidth = 1
    ctx.setLineDash([3, 4])
    ctx.stroke()
    ctx.setLineDash([])
  }

  // 'peaking': expanding ripple ring — signals a theme at maximum strength
  if (themeStatus === 'peaking' && !highlightActive) {
    const growT = (now / 2200) % 1
    const growR = r + growT * 10
    const growAlpha = (1 - growT) * 0.35
    ctx.beginPath()
    ctx.arc(x, y, growR, 0, Math.PI * 2)
    ctx.strokeStyle = color + Math.round(growAlpha * 255).toString(16).padStart(2, '0')
    ctx.lineWidth = 1.2
    ctx.stroke()
  }

  // 'fading': dim the node further
  if (themeStatus === 'fading') {
    ctx.globalAlpha = Math.min(alpha, highlightActive && isHighlighted ? 0.5 : 0.28)
  }

  // cluster-level nodes get a double ring to show they're containers
  const isCluster = node.type === 'theme' && entity?.kind === 'cluster'

  // glow
  if (isSelected || isHovered || (highlightActive && isHighlighted)) {
    const glowRadius = r * (isSelected ? 3.2 : 2.2)
    const grd = ctx.createRadialGradient(x, y, r * 0.5, x, y, glowRadius)
    grd.addColorStop(0, color + '55')
    grd.addColorStop(1, color + '00')
    ctx.beginPath()
    ctx.arc(x, y, glowRadius, 0, Math.PI * 2)
    ctx.fillStyle = grd
    ctx.fill()
  }

  // outer ring for selected
  if (isSelected) {
    ctx.beginPath()
    ctx.arc(x, y, r + 3, 0, Math.PI * 2)
    ctx.strokeStyle = color
    ctx.lineWidth = 1.5
    ctx.stroke()
  }

  // main circle
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)

  if (node.type === 'holding') {
    // solid ring with dark center — clearly a "company node"
    ctx.fillStyle = color
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x, y, r * 0.62, 0, Math.PI * 2)
    ctx.fillStyle = BG
    ctx.fill()
    // thematic-exposure arc — clockwise fill of inner ring proportional to
    // fraction of connected themes with consensusShift > 0 & conflictScore < 50
    const exposure = metrics?.thematicExposure.get(node.id) ?? 0
    if (exposure > 0.05 && alpha > 0.5) {
      const arcR = r * 0.42
      const start = -Math.PI / 2
      const end   = start + exposure * Math.PI * 2
      ctx.beginPath()
      ctx.arc(x, y, arcR, start, end)
      ctx.strokeStyle = exposure > 0.65 ? '#34d399' : exposure > 0.35 ? '#fbbf24' : '#f87171'
      ctx.lineWidth = arcR * 0.55
      ctx.lineCap = 'round'
      ctx.stroke()
      ctx.lineCap = 'butt'
    }
  } else if (node.type === 'voice') {
    // avatar chip: colored border + initials inside
    ctx.fillStyle = color + '28'
    ctx.fill()
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.stroke()
    // initials text centered
    if (voiceEntity?.avatarInitials) {
      const fontSize = Math.max(7, Math.min(r * 0.55, 12)) / Math.max(globalScale, 0.5)
      ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = isHighlighted || !highlightActive ? color : color + '66'
      ctx.fillText(voiceEntity.avatarInitials, x, y)
    }
  } else {
    // themes and beliefs: lighter, more translucent — they are annotations, not primary entities
    const fillAlpha = isHighlighted || !highlightActive ? '55' : '22'
    ctx.fillStyle = color + fillAlpha
    ctx.fill()
    ctx.strokeStyle = color + (isHighlighted || !highlightActive ? '88' : '44')
    ctx.lineWidth = isCluster ? 1.5 : 0.7
    ctx.stroke()
    if (isCluster) {
      ctx.beginPath()
      ctx.arc(x, y, r + 3.5, 0, Math.PI * 2)
      ctx.strokeStyle = color + '25'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }

  // label
  const labelScale = Math.max(globalScale, 0.8)
  const fontSize = Math.max(9, Math.min(13, r * 0.8)) / labelScale
  const showLabel = globalScale > 0.7 || node.type === 'holding' || isHighlighted || isCluster

  if (showLabel) {
    ctx.font = `${node.type === 'holding' || isCluster ? '700' : '500'} ${fontSize}px Inter, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    const label = node.label.length > 20 ? node.label.slice(0, 18) + '…' : node.label
    const textY = y + r + (isCluster ? 5 : 3) / labelScale

    ctx.fillStyle = BG + 'cc'
    ctx.fillText(label, x + 0.5, textY + 0.5)
    ctx.fillStyle = isHighlighted || !highlightActive ? (node.type === 'holding' ? color : '#e2e8f0') : '#4b5563'
    ctx.fillText(label, x, textY)
  }

  ctx.globalAlpha = 1.0
}

// ─── Custom edge renderer ─────────────────────────────────────────────────────

function drawEdge(
  link: RenderLink & { source: { x: number; y: number }; target: { x: number; y: number } },
  ctx: CanvasRenderingContext2D,
  isHighlighted: boolean,
  highlightActive: boolean,
  axisDimmed = false,
) {
  const sx = link.source.x
  const sy = link.source.y
  const tx = link.target.x
  const ty = link.target.y

  const alpha = axisDimmed
    ? 0.04
    : highlightActive
    ? (isHighlighted ? Math.min(0.85, link.strength) : 0)
    : Math.min(0.45, link.strength * 0.6)
  const color = AXIS_COLORS[link.axis] ?? '#888'
  const width = Math.max(0.5, link.strength * 3.5)

  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.moveTo(sx, sy)

  if (!link.confident) {
    ctx.setLineDash([4, 6])
  } else {
    ctx.setLineDash([])
  }

  ctx.lineTo(tx, ty)
  ctx.strokeStyle = (!axisDimmed && isHighlighted) ? color : '#94a3b8'
  ctx.lineWidth = isHighlighted && !axisDimmed ? width : Math.max(0.3, width * 0.4)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = 1.0
}

// ─── Filter bar component ─────────────────────────────────────────────────────

const AXES = [
  { id: 'all',        label: 'All',        color: '#94a3b8' },
  { id: 'valuechain', label: 'Value Chain', color: '#34d399' },
  { id: 'semantic',   label: 'Semantic',   color: '#818cf8' },
  { id: 'geographic', label: 'Geographic', color: '#f472b6' },
  { id: 'sector',     label: 'Sector',     color: '#fbbf24' },
  { id: 'macro',      label: 'Macro',      color: '#60a5fa' },
]

const GEO_COUNTRIES = ['US', 'Taiwan', 'China', 'France', 'Canada', 'Denmark', 'Global'] as const

function FilterBar() {
  const { activeAxis, setActiveAxis, setGeoFilter } = useMapStore()
  return (
    <div className="filter-bar">
      {AXES.map(a => (
        <button
          key={a.id}
          className={`filter-btn ${activeAxis === a.id ? 'active' : ''}`}
          style={activeAxis === a.id ? { borderColor: a.color, color: a.color, backgroundColor: a.color + '18' } : {}}
          onClick={() => { setActiveAxis(a.id as any); if (a.id !== 'geographic') setGeoFilter(null) }}
        >
          <span className="filter-dot" style={{ backgroundColor: a.color }} />
          {a.label}
        </button>
      ))}
    </div>
  )
}

function GeoFilterBar() {
  const { geoFilter, setGeoFilter } = useMapStore()
  return (
    <div className="geo-filter-bar">
      <span className="geo-filter-label">exposure</span>
      <button className={`geo-chip ${!geoFilter ? 'active' : ''}`} onClick={() => setGeoFilter(null)}>All</button>
      {GEO_COUNTRIES.map(c => (
        <button
          key={c}
          className={`geo-chip ${geoFilter === c ? 'active' : ''}`}
          onClick={() => setGeoFilter(geoFilter === c ? null : c)}
        >{c}</button>
      ))}
    </div>
  )
}

function Legend() {
  return (
    <div className="legend">
      <div className="legend-section-label">nodes</div>
      {(['holding', 'theme', 'thesis', 'voice'] as const).map(type => (
        <div key={type} className="legend-item">
          <span className="legend-dot" style={{ backgroundColor: NODE_COLORS[type] }} />
          <span className="legend-label">{type === 'holding' ? 'holding (size = mkt cap)' : type}</span>
        </div>
      ))}
      <div className="legend-divider" />
      <div className="legend-section-label">signal flow</div>
      {AXES.filter(a => a.id !== 'all').map(a => (
        <div key={a.id} className="legend-item">
          <span className="legend-particle-dot" style={{ backgroundColor: a.color, boxShadow: `0 0 4px ${a.color}88` }} />
          <span className="legend-label">{a.label}</span>
        </div>
      ))}
    </div>
  )
}

// ─── Hover tooltip ───────────────────────────────────────────────────────────

const TYPE_LABELS: Record<string, string> = {
  holding: 'HOLDING', theme: 'THEME', thesis: 'THESIS', voice: 'VOICE',
}

function HoverTooltip({
  node,
  x,
  y,
  containerWidth,
}: {
  node: RenderNode
  x: number
  y: number
  containerWidth: number
}) {
  const color = NODE_COLORS[node.type] ?? '#888'
  const label = node.type === 'holding'
    ? `(${(node.entity as any).ticker}) ${node.entity.type === 'holding' ? (node.entity as any).name : node.label}`
    : node.label

  // keep tooltip inside container
  const tipW = 200
  const left = Math.min(x + 16, containerWidth - tipW - 8)
  const top  = Math.max(y - 36, 8)

  return (
    <div
      className="hover-tooltip"
      style={{ left, top, '--tip-color': color } as React.CSSProperties}
    >
      <span className="hover-tip-badge" style={{ backgroundColor: color + '22', color }}>
        {TYPE_LABELS[node.type]}
      </span>
      <span className="hover-tip-name">{label}</span>
      <div className="hover-tip-impact">
        <div className="hover-tip-bar" style={{ width: `${node.impact * 100}%`, background: color }} />
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function EconomicMap() {
  const graphRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 })
  const [graphData, setGraphData] = useState<{ nodes: RenderNode[]; links: RenderLink[] } | null>(null)
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null)
  const engineGraph = useRef(buildGraph())
  // screen-space hit targets updated every frame in onRenderFramePre
  const sectorBlobsRef = useRef<Array<{sector: string; screenCx: number; screenCy: number; screenR: number}>>([])
  const thematicAreasRef = useRef<Array<{nodeId: string; screenCx: number; screenCy: number; screenR: number}>>([])
  const [hoveredInteractive, setHoveredInteractive] = useState<string | null>(null)
  // prevent zoomToFit re-firing on every engine stop
  const zoomedToFit = useRef(false)
  // pinned holding positions (sector-angle layout) — cleared when switching lens, restored on return to 'all'
  const holdingSectorPosRef = useRef<Map<string, {x: number; y: number}>>(new Map())

  const {
    selectedNodeId,
    highlightedNodes,
    setHighlightedNodes,
    selectNode,
    hoveredNodeId,
    setHoveredNodeId,
    activeAxis,
    setActiveAxis,
    setRenderGraph,
    pendingFocusNodeId,
    clearPendingFocus,
    portfolioFocusOn,
    togglePortfolioFocus,
    geoFilter,
    setGeoFilter,
    graphMetrics,
    setGraphMetrics,
  } = useMapStore()

  // set of all node IDs reachable (≤2 hops) from any portfolio holding
  const portfolioFocusSet = useMemo(() => {
    const eg = engineGraph.current
    const s = new Set<string>()
    for (const h of allHoldings) {
      const connected = getConnectedSubgraph(eg, h.id, 'all', 2)
      connected.forEach(id => s.add(id))
    }
    return s
  }, [])

  // expose test hook for dev verification
  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).__mapClickNode = (id: string) => {
        const eg = engineGraph.current
        const entity = eg.nodes.get(id)
        const neighbors = getNeighbors(eg, id)
        const connected = getConnectedSubgraph(eg, id, 'all', 3)
        setHighlightedNodes(connected)
        selectNode(id, entity ?? null, neighbors)
      }
    }
  }, [selectNode, setHighlightedNodes])

  // build graph + lock in all positions BEFORE setGraphData so warmupTicks see correct fx/fy from tick 1
  useEffect(() => {
    const metrics = computeMetrics(engineGraph.current, thesisValidationSignals)
    setGraphMetrics(metrics)
    const rg = buildRenderGraph(engineGraph.current, metrics)
    const HOLDING_RING = 150
    const freeRings: Record<string, number> = { thesis: 60, theme: 215, voice: 275 }
    const countByType: Record<string, number> = {}
    rg.nodes.forEach(n => { countByType[n.type] = (countByType[n.type] ?? 0) + 1 })

    // Pin each holding at its sector-angle position. fx/fy must be set here so that
    // warmupTicks (which run synchronously before any useEffect) never see unpinned holdings.
    const holdingsBySec: Record<string, any[]> = {}
    for (const n of rg.nodes) {
      if (n.type === 'holding') {
        const sector = (n.entity as Instrument).sector ?? 'Other'
        if (!holdingsBySec[sector]) holdingsBySec[sector] = []
        holdingsBySec[sector].push(n)
      }
    }
    for (const [sector, hols] of Object.entries(holdingsBySec)) {
      const baseAngle = SECTOR_ANGLES[sector] ?? 0
      hols.forEach((n: any, i: number) => {
        const angle = baseAngle + (i - (hols.length - 1) / 2) * 0.28
        n.fx = HOLDING_RING * Math.cos(angle)
        n.fy = HOLDING_RING * Math.sin(angle)
        n.x = n.fx; n.y = n.fy; n.vx = 0; n.vy = 0
        holdingSectorPosRef.current.set(n.id, { x: n.fx as number, y: n.fy as number })
      })
    }

    // Sector-aware pre-positioning:
    // Themes are placed at the angular centroid of their connected holdings so
    // related entities cluster sectorially from the start (AI themes near NVDA/TSM/MSFT,
    // energy themes near NEE/CCJ/XOM, etc.). Voices and theses follow their themes.
    const nodeById = new Map(rg.nodes.map(n => [n.id, n]))

    // Collect holding positions (already pinned above via fx/fy)
    const holdingPosById = new Map<string, { x: number; y: number }>()
    for (const n of rg.nodes) {
      if (n.type === 'holding' && (n as any).fx != null) {
        holdingPosById.set(n.id, { x: (n as any).fx, y: (n as any).fy })
      }
    }

    // Returns the angle (radians) toward the centroid of posMap nodes connected to nodeId
    const sectorAngleFor = (
      nodeId: string,
      targetType: string,
      posMap: Map<string, { x: number; y: number }>,
      fallbackIdx: number,
      fallbackTotal: number,
    ): number => {
      const pts: { x: number; y: number }[] = []
      for (const l of rg.links) {
        const s = l.source as unknown as string
        const t = l.target as unknown as string
        const nb = s === nodeId ? t : t === nodeId ? s : null
        if (!nb) continue
        const nbNode = nodeById.get(nb)
        if (!nbNode || nbNode.type !== targetType) continue
        const pos = posMap.get(nb)
        if (pos) pts.push(pos)
      }
      if (pts.length > 0) {
        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
        const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
        return Math.atan2(cy, cx)
      }
      return (fallbackIdx / Math.max(fallbackTotal, 1)) * Math.PI * 2 - Math.PI / 2
    }

    // 1. Themes → angular centroid of connected holdings
    const themeNodes = rg.nodes.filter(n => n.type === 'theme')
    const themeCount = themeNodes.length
    const themePosById = new Map<string, { x: number; y: number }>()
    let themeNoConn = 0
    for (const n of themeNodes) {
      const angle = sectorAngleFor(n.id, 'holding', holdingPosById, themeNoConn, themeCount)
      if (!rg.links.some(l => {
        const s = l.source as unknown as string, t = l.target as unknown as string
        const nb = s === n.id ? t : t === n.id ? s : null
        return nb ? nodeById.get(nb)?.type === 'holding' : false
      })) themeNoConn++
      const r = freeRings['theme'] ?? 215
      ;(n as any).x = Math.cos(angle) * r
      ;(n as any).y = Math.sin(angle) * r
      themePosById.set(n.id, { x: (n as any).x, y: (n as any).y })
    }

    // 2. Theses → angular centroid of connected themes
    const thesisNodes = rg.nodes.filter(n => n.type === 'thesis')
    const thesisCount = thesisNodes.length
    let thesisNoConn = 0
    for (const n of thesisNodes) {
      const angle = sectorAngleFor(n.id, 'theme', themePosById, thesisNoConn, thesisCount)
      if (!rg.links.some(l => {
        const s = l.source as unknown as string, t = l.target as unknown as string
        const nb = s === n.id ? t : t === n.id ? s : null
        return nb ? nodeById.get(nb)?.type === 'theme' : false
      })) thesisNoConn++
      const r = freeRings['thesis'] ?? 60
      ;(n as any).x = Math.cos(angle) * r
      ;(n as any).y = Math.sin(angle) * r
    }

    // 3. Voices → angular centroid of connected themes
    const voiceNodes = rg.nodes.filter(n => n.type === 'voice')
    const voiceCount = voiceNodes.length
    let voiceNoConn = 0
    for (const n of voiceNodes) {
      const angle = sectorAngleFor(n.id, 'theme', themePosById, voiceNoConn, voiceCount)
      if (!rg.links.some(l => {
        const s = l.source as unknown as string, t = l.target as unknown as string
        const nb = s === n.id ? t : t === n.id ? s : null
        return nb ? nodeById.get(nb)?.type === 'theme' : false
      })) voiceNoConn++
      const r = freeRings['voice'] ?? 275
      ;(n as any).x = Math.cos(angle) * r
      ;(n as any).y = Math.sin(angle) * r
    }

    setGraphData(rg)
    setRenderGraph(rg)
  }, [setRenderGraph, setGraphMetrics])

  // configure d3 forces after graph mounts (holdings are already pinned in graph-build effect above)
  const forcesConfigured = useRef(false)
  useEffect(() => {
    if (!graphData || forcesConfigured.current) return
    const timer = setTimeout(() => {
      const fg = graphRef.current
      if (!fg) return
      forcesConfigured.current = true

      fg.d3Force('charge')?.strength(-350)
      fg.d3Force('link')?.distance((link: any) => {
        const s = (link as RenderLink).strength ?? 0.5
        return 50 + (1 - s) * 80
      })
      fg.d3Force('center')?.strength(0.02)

      // Radial force keeps free nodes on their concentric rings
      const typeRadius: Record<string, number> = { thesis: 60, theme: 215, voice: 275 }
      const radialStrengths: Record<string, number> = { thesis: 0.55, theme: 0.25, voice: 0.30 }
      const nodes = graphData.nodes
      const radialForce = (alpha: number) => {
        for (const node of nodes) {
          const rn = node as any
          if (rn.type === 'holding') continue
          if (rn.x == null || rn.y == null) continue
          const r = typeRadius[rn.type] ?? 200
          const strength = radialStrengths[rn.type] ?? 0.20
          const dist = Math.sqrt(rn.x * rn.x + rn.y * rn.y) || 1
          rn.vx = (rn.vx ?? 0) + (rn.x / dist * r - rn.x) * strength * alpha
          rn.vy = (rn.vy ?? 0) + (rn.y / dist * r - rn.y) * strength * alpha
        }
      }
      fg.d3Force('radial', radialForce)

      fg.d3ReheatSimulation()
      setTimeout(() => {
        if (!zoomedToFit.current && graphRef.current) {
          zoomedToFit.current = true
          graphRef.current.centerAt(0, 0, 400)
          graphRef.current.zoom(1.8, 400)
        }
      }, 2200)
    }, 200)
    return () => clearTimeout(timer)
  }, [graphData])

  // handle external camera focus requests (from TakeawayCard, SoWhatPanel neighbor clicks)
  useEffect(() => {
    if (!pendingFocusNodeId || !graphRef.current || !graphData) return
    const node = graphData.nodes.find(n => n.id === pendingFocusNodeId)
    if (node && node.x != null && node.y != null) {
      graphRef.current.centerAt(node.x, node.y, 600)
      graphRef.current.zoom(2.8, 600)
    }
    clearPendingFocus()
  }, [pendingFocusNodeId, graphData, clearPendingFocus])

  // update highlighted when axis filter changes
  useEffect(() => {
    if (!selectedNodeId) return
    const axis = activeAxis === 'all' ? 'all' : activeAxis as any
    const connected = getConnectedSubgraph(engineGraph.current, selectedNodeId, axis, 3)
    setHighlightedNodes(connected)
  }, [activeAxis, selectedNodeId, setHighlightedNodes])

  // Physically rearrange the graph when a lens is selected.
  // Holdings animate toward cluster positions; themes/voices follow via link forces.
  useEffect(() => {
    const fg = graphRef.current
    if (!fg || !graphData || !forcesConfigured.current) return

    fg.d3Force('axisCluster', null) // clear previous

    if (activeAxis !== 'all') {
      // Release holding pins so the cluster force can animate them to lens positions
      for (const n of graphData.nodes) {
        const rn = n as RenderNode & { fx?: number; fy?: number }
        if (rn.type === 'holding') { delete rn.fx; delete rn.fy }
      }
    } else {
      // Restore sector-angle pins when returning to the default 'all' view
      for (const n of graphData.nodes) {
        const rn = n as RenderNode & { fx?: number; fy?: number }
        if (rn.type !== 'holding') continue
        const pos = holdingSectorPosRef.current.get(rn.id)
        if (pos) { rn.fx = pos.x; rn.fy = pos.y }
      }
    }

    if (activeAxis !== 'all') {
      const nodes = graphData.nodes
      const clusterForce = (alpha: number) => {
        for (const node of nodes) {
          const rn = node as RenderNode & { x: number; y: number; vx: number; vy: number }
          if (rn.type !== 'holding') continue
          const instr = rn.entity as Instrument
          let tx = 0, ty = 0

          if (activeAxis === 'sector') {
            const pos = SECTOR_POSITIONS[instr.sector]
            if (!pos) continue
            tx = pos.x; ty = pos.y
          } else if (activeAxis === 'geographic') {
            const pos = GEO_POSITIONS[instr.geography]
            if (!pos) continue
            tx = pos.x; ty = pos.y
          } else if (activeAxis === 'valuechain') {
            ty = VALUECHAIN_Y[instr.sector] ?? 0; tx = 0
          } else if (activeAxis === 'macro') {
            // rates-sensitive left ↔ commodity/real-asset right
            const macroX: Record<string, number> = {
              Financials: -300, Utilities: -180, Healthcare: -100,
              Technology: 0, Industrials: 80, Energy: 160,
              Semiconductors: 200, Mining: 260, Commodities: 300,
              Shipping: 100, Luxury: -50,
            }
            tx = macroX[instr.sector] ?? 0; ty = 0
          } else if (activeAxis === 'semantic') {
            // group by AI/Energy/Geo/China belief cluster
            const semX: Record<string, number> = {
              Semiconductors: -280, Technology: -180, Industrials: -60,
              Utilities: 60, Energy: 60, Mining: 180, Commodities: 180,
              Healthcare: -120, Financials: 240, Shipping: 280, Luxury: 300,
            }
            tx = semX[instr.sector] ?? 0; ty = 0
          }

          rn.vx = (rn.vx ?? 0) + (tx - (rn.x ?? 0)) * 0.12 * alpha
          rn.vy = (rn.vy ?? 0) + (ty - (rn.y ?? 0)) * 0.12 * alpha
        }
      }
      fg.d3Force('axisCluster', clusterForce)
    }

    fg.d3ReheatSimulation()
  }, [activeAxis, graphData])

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

  const handleNodeClick = useCallback((node: RenderNode) => {
    if (node.id === selectedNodeId) {
      selectNode(null, null, [])
      setHighlightedNodes(new Set())
      return
    }
    const axis = activeAxis === 'all' ? 'all' : activeAxis as any
    const connected = getConnectedSubgraph(engineGraph.current, node.id, axis, 3)
    const neighbors = getNeighbors(engineGraph.current, node.id)
    setHighlightedNodes(connected)
    selectNode(node.id, node.entity, neighbors)

    // gentle zoom toward clicked node
    if (graphRef.current && node.x != null && node.y != null) {
      graphRef.current.centerAt(node.x, node.y, 600)
      graphRef.current.zoom(2.5, 600)
    }
  }, [selectedNodeId, activeAxis, selectNode, setHighlightedNodes])

  const handleBackgroundClick = useCallback((event: MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect) {
      const clickX = event.clientX - rect.left
      const clickY = event.clientY - rect.top

      // Check thematic fasci first (higher priority — smaller target)
      for (const area of thematicAreasRef.current) {
        if (Math.hypot(clickX - area.screenCx, clickY - area.screenCy) < area.screenR) {
          const node = graphData?.nodes.find(n => n.id === area.nodeId)
          if (node) {
            const eg = engineGraph.current
            const connected = getConnectedSubgraph(eg, area.nodeId, activeAxis === 'all' ? 'all' : activeAxis as any, 3)
            const neighbors = getNeighbors(eg, area.nodeId)
            setHighlightedNodes(connected)
            selectNode(area.nodeId, node.entity, neighbors)
            const nx = (node as any).x, ny = (node as any).y
            if (graphRef.current && nx != null) {
              graphRef.current.centerAt(nx, ny, 600)
              graphRef.current.zoom(2.0, 600)
            }
            return
          }
        }
      }

      // Check sector blobs
      for (const blob of sectorBlobsRef.current) {
        if (Math.hypot(clickX - blob.screenCx, clickY - blob.screenCy) < blob.screenR) {
          if (graphData) {
            const sectorNodes = graphData.nodes.filter(n =>
              n.type === 'holding' && (n.entity as Instrument).sector === blob.sector
            )
            const ids = new Set<string>(sectorNodes.map(n => n.id))
            for (const n of sectorNodes) {
              getConnectedSubgraph(engineGraph.current, n.id, 'all', 1).forEach(id => ids.add(id))
            }
            setHighlightedNodes(ids)
            setActiveAxis('sector')
          }
          return
        }
      }
    }

    selectNode(null, null, [])
    setHighlightedNodes(new Set())
  }, [graphData, activeAxis, selectNode, setHighlightedNodes, setActiveAxis])

  // nodes that have at least one edge on the active axis (used to dim others)
  const axisActiveNodes = useMemo(() => {
    if (!graphData || activeAxis === 'all') return null
    const s = new Set<string>()
    for (const l of graphData.links) {
      if ((l as RenderLink).axis === activeAxis) {
        const src = (l as any).source
        const tgt = (l as any).target
        s.add(typeof src === 'object' ? src.id : src)
        s.add(typeof tgt === 'object' ? tgt.id : tgt)
      }
    }
    return s
  }, [graphData, activeAxis])

  // geographic exposure sub-filter: holdings matching domicile OR geoExposure
  const geoFilterSet = useMemo(() => {
    if (!graphData || activeAxis !== 'geographic' || !geoFilter) return null
    const s = new Set<string>()
    for (const n of graphData.nodes) {
      const rn = n as RenderNode
      if (rn.type !== 'holding') continue
      const instr = rn.entity as Instrument
      if (instr.geography === geoFilter || (instr.geoExposure ?? []).includes(geoFilter)) {
        s.add(rn.id)
      }
    }
    return s
  }, [graphData, activeAxis, geoFilter])

  const nodeCanvasObject = useCallback((node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
    const rn = node as RenderNode
    const noSelection = highlightedNodes.size === 0
    const portfolioDimmed = portfolioFocusOn && noSelection && !portfolioFocusSet.has(rn.id)
    const axisDimmedNode = axisActiveNodes !== null && noSelection && !axisActiveNodes.has(rn.id)
    // geo exposure filter: dim holdings not matching the selected country
    const geoDimmed = geoFilterSet !== null && noSelection && rn.type === 'holding' && !geoFilterSet.has(rn.id)
    const dimmed = portfolioDimmed || axisDimmedNode || geoDimmed
    const isHighlighted = dimmed ? false : (noSelection || highlightedNodes.has(rn.id))
    const isSelected = rn.id === selectedNodeId
    const isHovered = rn.id === hoveredNodeId
    const anyFilter = highlightedNodes.size > 0 || portfolioFocusOn || axisActiveNodes !== null || geoFilterSet !== null
    drawNode(rn, ctx, globalScale, isHighlighted, isSelected, isHovered, anyFilter, Date.now(), graphMetrics)
  }, [highlightedNodes, selectedNodeId, hoveredNodeId, axisActiveNodes, portfolioFocusOn, portfolioFocusSet, geoFilterSet, graphMetrics])

  const linkCanvasObject = useCallback((link: any, ctx: CanvasRenderingContext2D) => {
    const rl = link as RenderLink & { source: any; target: any }
    if (!rl.source?.x || !rl.target?.x) return

    // Affinity edges: only visible in Explore mode (no signal highlight active)
    if (rl.kind === 'affinity') {
      if (highlightedNodes.size > 0) return  // hidden during signal focus
      ctx.globalAlpha = 0.10
      ctx.setLineDash([2, 6])
      ctx.beginPath()
      ctx.moveTo(rl.source.x, rl.source.y)
      ctx.lineTo(rl.target.x, rl.target.y)
      ctx.strokeStyle = '#475569'
      ctx.lineWidth = Math.max(0.5, rl.strength * 1.5)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1.0
      return
    }

    const noSelection = highlightedNodes.size === 0
    const sourceHighlighted = noSelection || highlightedNodes.has(rl.source.id)
    const targetHighlighted = noSelection || highlightedNodes.has(rl.target.id)
    const edgeHighlighted = sourceHighlighted && targetHighlighted
    const axisDimmed = activeAxis !== 'all' && noSelection && rl.axis !== activeAxis
    const portfolioEdgeDimmed = portfolioFocusOn && noSelection &&
      (!portfolioFocusSet.has(rl.source.id) || !portfolioFocusSet.has(rl.target.id))
    const geoEdgeDimmed = geoFilterSet !== null && noSelection && (
      rl.source.type === 'holding' && rl.target.type === 'holding' &&
      !geoFilterSet.has(rl.source.id) && !geoFilterSet.has(rl.target.id)
    )
    drawEdge(rl, ctx, edgeHighlighted, highlightedNodes.size > 0, axisDimmed || portfolioEdgeDimmed || geoEdgeDimmed)
  }, [highlightedNodes, activeAxis, portfolioFocusOn, portfolioFocusSet, geoFilterSet])

  const handleContainerMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    setMousePos({ x, y })

    // detect hover over interactive canvas regions (sector blobs, fasci)
    let found: string | null = null
    for (const blob of sectorBlobsRef.current) {
      if (Math.hypot(x - blob.screenCx, y - blob.screenCy) < blob.screenR) {
        found = `sector:${blob.sector}`
        break
      }
    }
    if (!found) {
      for (const area of thematicAreasRef.current) {
        if (Math.hypot(x - area.screenCx, y - area.screenCy) < area.screenR) {
          found = `theme:${area.nodeId}`
          break
        }
      }
    }
    setHoveredInteractive(found)
  }, [setHoveredInteractive])

  const handleContainerMouseLeave = useCallback(() => {
    setMousePos(null)
    setHoveredNodeId(null)
  }, [setHoveredNodeId])

  const hoveredRenderNode = hoveredNodeId && graphData
    ? graphData.nodes.find(n => n.id === hoveredNodeId) ?? null
    : null

  const handleReset = useCallback(() => {
    selectNode(null, null, [])
    setHighlightedNodes(new Set())
    if (graphRef.current) graphRef.current.zoomToFit(600, 60)
  }, [selectNode, setHighlightedNodes])

  // fit view on first engine stop — uses a gentle fixed zoom rather than fitting to all nodes,
  // which would zoom out too far when an outlier belief drifts from its ring
  const handleEngineStop = useCallback(() => {
    if (zoomedToFit.current) return
    zoomedToFit.current = true
    const fg = graphRef.current
    if (!fg) return
    // shift graph slightly right so it's visible next to the TakeawayCard overlay
    fg.centerAt(0, 0, 600)
    fg.zoom(1.8, 600)
  }, [])

  // pre-frame: sector region blobs (graph space) + nebula glows (screen space)
  const onRenderFramePre = useCallback((ctx: CanvasRenderingContext2D) => {
    const w = dimensions.width
    const h = dimensions.height
    if (w === 0 || h === 0) return

    // reset hit targets — rebuilt from current node positions each frame
    sectorBlobsRef.current = []
    thematicAreasRef.current = []

    // capture graph→screen transform so we can store hit targets in screen space
    const tm = ctx.getTransform()  // DOMMatrix: sx = gx*a + e, sy = gy*d + f
    const toScreenX = (gx: number) => gx * tm.a + tm.e
    const toScreenY = (gy: number) => gy * tm.d + tm.f

    // ── Sector territory blobs (drawn in graph space — follows nodes) ──────────
    if (graphData) {
      const sectorMap: Record<string, Array<{ x: number; y: number }>> = {}
      for (const n of graphData.nodes) {
        if (n.type === 'holding' && n.x != null && n.y != null) {
          const sector = (n.entity as Instrument).sector ?? 'Other'
          if (!sectorMap[sector]) sectorMap[sector] = []
          sectorMap[sector].push({ x: n.x, y: n.y })
        }
      }
      for (const [sector, pts] of Object.entries(sectorMap)) {
        if (pts.length === 0) continue
        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
        const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
        const maxD = Math.max(...pts.map(p => Math.hypot(p.x - cx, p.y - cy)), 40)
        const blobR = Math.max(95, maxD + 85)
        const hex = SECTOR_COLORS[sector] ?? '#888888'
        const ri = parseInt(hex.slice(1, 3), 16)
        const gi = parseInt(hex.slice(3, 5), 16)
        const bi = parseInt(hex.slice(5, 7), 16)
        const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, blobR)
        grd.addColorStop(0,    `rgba(${ri},${gi},${bi},0.20)`)
        grd.addColorStop(0.55, `rgba(${ri},${gi},${bi},0.09)`)
        grd.addColorStop(1,    `rgba(${ri},${gi},${bi},0)`)
        ctx.beginPath()
        ctx.arc(cx, cy, blobR, 0, Math.PI * 2)
        ctx.fillStyle = grd
        ctx.fill()
        // sector label
        ctx.font = `600 10px Inter, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = `rgba(${ri},${gi},${bi},0.55)`
        ctx.fillText(sector.toUpperCase(), cx, cy - blobR + 14)
        // store screen-space hit target (use inner 70% of blob — outer edge is near-transparent)
        sectorBlobsRef.current.push({
          sector,
          screenCx: toScreenX(cx),
          screenCy: toScreenY(cy),
          screenR:  Math.abs(blobR * 0.70 * tm.a),
        })
      }

      // ── Thematic currents (fasci tematici) ─────────────────────────────────
      const THEMATIC_PALETTE = [
        '#60a5fa','#818cf8','#34d399','#f472b6','#fb923c',
        '#22d3ee','#a78bfa','#fbbf24','#6ee7b7','#fda4af',
      ]
      let themeColorIdx = 0
      for (const n of graphData.nodes) {
        if (n.type !== 'theme' || n.x == null || n.y == null) continue
        const tx = n.x!, ty = n.y!
        const colorHex = THEMATIC_PALETTE[themeColorIdx % THEMATIC_PALETTE.length]
        themeColorIdx++
        const tRi = parseInt(colorHex.slice(1, 3), 16)
        const tGi = parseInt(colorHex.slice(3, 5), 16)
        const tBi = parseInt(colorHex.slice(5, 7), 16)

        const holdingPts: Array<{ x: number; y: number }> = []
        for (const l of graphData.links) {
          const lk = l as any
          const src = typeof lk.source === 'object' ? lk.source : null
          const tgt = typeof lk.target === 'object' ? lk.target : null
          if (!src || !tgt) continue
          if (src.id === n.id && tgt.type === 'holding' && tgt.x != null)
            holdingPts.push({ x: tgt.x, y: tgt.y })
          else if (tgt.id === n.id && src.type === 'holding' && src.x != null)
            holdingPts.push({ x: src.x, y: src.y })
        }
        if (holdingPts.length < 2) continue

        holdingPts.sort((a, b) =>
          Math.atan2(a.y - ty, a.x - tx) - Math.atan2(b.y - ty, b.x - tx)
        )

        ctx.beginPath()
        ctx.moveTo(tx, ty)
        ctx.lineTo(holdingPts[0].x, holdingPts[0].y)
        for (let i = 1; i < holdingPts.length; i++) {
          const prev = holdingPts[i - 1], curr = holdingPts[i]
          const mx = (prev.x + curr.x) / 2, my = (prev.y + curr.y) / 2
          ctx.quadraticCurveTo(prev.x, prev.y, mx, my)
        }
        const last = holdingPts[holdingPts.length - 1]
        ctx.quadraticCurveTo(last.x, last.y, tx, ty)
        ctx.closePath()
        ctx.fillStyle = `rgba(${tRi},${tGi},${tBi},0.08)`
        ctx.fill()
        ctx.strokeStyle = `rgba(${tRi},${tGi},${tBi},0.25)`
        ctx.lineWidth = 1
        ctx.setLineDash([5, 6])
        ctx.lineCap = 'round'
        ctx.stroke()
        ctx.setLineDash([])

        // draw theme name label in the fascio body (between theme node and holdings arc)
        const arcCx = holdingPts.reduce((s, p) => s + p.x, 0) / holdingPts.length
        const arcCy = holdingPts.reduce((s, p) => s + p.y, 0) / holdingPts.length
        const labelX = tx * 0.45 + arcCx * 0.55
        const labelY = ty * 0.45 + arcCy * 0.55
        ctx.font = `500 8px Inter, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = `rgba(${tRi},${tGi},${tBi},0.50)`
        ctx.fillText(n.label.toUpperCase(), labelX, labelY)

        // store screen-space hit target for click/hover detection
        thematicAreasRef.current.push({
          nodeId: n.id as string,
          screenCx: toScreenX(labelX),
          screenCy: toScreenY(labelY),
          screenR:  Math.max(20, Math.abs(38 * tm.a)),
        })
      }
    }

    // ── Nebula glows (screen space) ──────────────────────────────────────────
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const blob = (bx: number, by: number, br: number, rgb: string, alpha: number) => {
      const grd = ctx.createRadialGradient(bx, by, 0, bx, by, br)
      grd.addColorStop(0,   `rgba(${rgb},${alpha})`)
      grd.addColorStop(0.45,`rgba(${rgb},${alpha * 0.2})`)
      grd.addColorStop(1,   'rgba(0,0,0,0)')
      ctx.beginPath()
      ctx.arc(bx, by, br, 0, Math.PI * 2)
      ctx.fillStyle = grd
      ctx.fill()
    }
    blob(w * 0.18, h * 0.45, w * 0.40, '75,35,155', 0.06)
    blob(w * 0.78, h * 0.62, w * 0.33, '20,65,145', 0.04)
    blob(w * 0.52, h * 0.18, w * 0.28, '25,90,65',  0.03)
    ctx.restore()
  }, [dimensions.width, dimensions.height, graphData])

  // always render the outer div so the ResizeObserver can measure it
  return (
    <div
      className="map-container"
      ref={containerRef}
      onMouseMove={handleContainerMouseMove}
      onMouseLeave={handleContainerMouseLeave}
      style={hoveredInteractive ? { cursor: 'pointer' } : undefined}
    >
      {(!graphData || dimensions.width === 0) && (
        <div className="map-loading">
          <div className="loading-pulse">◈</div>
          <span>Building the economic web…</span>
        </div>
      )}
      {graphData && dimensions.width > 0 && (<>
      <FilterBar />
      {activeAxis === 'geographic' && <GeoFilterBar />}
      <Legend />

      {/* Portfolio Focus toggle */}
      <button
        className={`portfolio-focus-btn ${portfolioFocusOn ? 'active' : ''}`}
        onClick={togglePortfolioFocus}
        title={portfolioFocusOn ? 'Show full market map' : 'Focus on your portfolio connections only'}
      >
        {portfolioFocusOn ? '◈ Portfolio Focus ON' : '◈ Portfolio Focus'}
      </button>

      <ForceGraph2D
        ref={graphRef}
        graphData={graphData}
        width={dimensions.width}
        height={dimensions.height}
        backgroundColor={BG}
        nodeCanvasObject={nodeCanvasObject}
        nodeCanvasObjectMode={() => 'replace'}
        linkCanvasObject={linkCanvasObject}
        linkCanvasObjectMode={() => 'replace'}
        onNodeClick={handleNodeClick as any}
        onBackgroundClick={handleBackgroundClick as any}
        onEngineStop={handleEngineStop}
        onNodeHover={(node) => setHoveredNodeId(node ? (node as RenderNode).id : null)}
        nodeRelSize={1}
        enableNodeDrag={true}
        warmupTicks={80}
        cooldownTicks={200}
        d3AlphaDecay={0.015}
        d3VelocityDecay={0.28}
        linkDirectionalParticles={(link: any) => {
          const rl = link as RenderLink
          if (rl.kind === 'affinity') return 0  // affinity edges never carry particles
          const srcId = typeof rl.source === 'object' ? (rl.source as any).id : rl.source
          const tgtId = typeof rl.target === 'object' ? (rl.target as any).id : rl.target
          // selected path: concentrated fast particles — signal propagation from voice → theme → holding
          if (highlightedNodes.size > 0) {
            return (highlightedNodes.has(srcId) && highlightedNodes.has(tgtId))
              ? Math.ceil(rl.strength * 4) + 2
              : 0
          }
          // portfolio focus: moderate particles on portfolio-connected edges only
          if (portfolioFocusOn) {
            if (!portfolioFocusSet.has(srcId) || !portfolioFocusSet.has(tgtId)) return 0
            return Math.ceil(rl.strength * 3)
          }
          // idle: no particles — the map is calm until you interact
          return 0
        }}
        linkDirectionalParticleSpeed={(link: any) => 0.007 + (link as RenderLink).strength * 0.014}
        linkDirectionalParticleWidth={(link: any) => Math.max(3, (link as RenderLink).strength * 6)}
        linkDirectionalParticleColor={(link: any) => AXIS_COLORS[(link as RenderLink).axis] ?? '#888'}
        nodeId="id"
        onRenderFramePre={onRenderFramePre as any}
      />

      {/* hover tooltip */}
      {hoveredRenderNode && mousePos && !selectedNodeId && (
        <HoverTooltip
          node={hoveredRenderNode}
          x={mousePos.x}
          y={mousePos.y}
          containerWidth={dimensions.width}
        />
      )}

      {/* reset view */}
      <button className="reset-btn" onClick={handleReset} title="Reset view">
        ◎
      </button>

      <div className="node-count-badge">
        {graphData.nodes.length} nodes · {graphData.links.length} edges
      </div>
      </>)}
    </div>
  )
}
