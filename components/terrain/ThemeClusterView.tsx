'use client'

import { useMemo, useState } from 'react'
import type { EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { buildRegionDefs } from '@/lib/engine/mapLayout'
import { themeIntensity, classifyMomentum } from '@/lib/engine/distance'
import { groupedTreemap, type TreemapGroupRect } from '@/lib/engine/treemap'
import { getNeighbors } from '@/lib/engine/graph'
import { themeConsensusHistory } from '@/lib/data/history'
import EvidenceStrip from '@/components/shared/EvidenceStrip'

interface Props {
  graph: EngineGraph
  metrics: GraphMetrics
}

const MOMENTUM_COLOR: Record<string, string> = {
  heating: 'var(--accent-gold)',
  cooling: 'var(--accent-blue)',
  stable:  'var(--text-muted)',
  forming: 'var(--accent-purple, #a78bfa)',
}

const MOMENTUM_ARROW: Record<string, string> = {
  heating: '▲',
  cooling: '▼',
  stable:  '—',
  forming: '◆',
}

const CANVAS_W = 960
const SCALE = 400

export default function ThemeClusterView({ graph, metrics }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const regions = useMemo(() => buildRegionDefs(graph, 'themeCluster'), [graph])

  const groups = useMemo(() => {
    const themesById = new Map(
      [...graph.nodes.values()].filter(e => e.type === 'theme').map(e => [e.id, e])
    )
    return regions.map(region => ({
      id: region.id,
      label: (themesById.get(region.id)?.label ?? region.id).toUpperCase(),
      items: region.themeIds
        .filter(tid => tid !== region.id) // sub-themes only (not the cluster root itself)
        .map(tid => {
          const t = themesById.get(tid)
          const intensity = t ? Math.abs(themeIntensity(t)) : 0.1
          return { id: tid, weight: Math.max(intensity * SCALE, 20) }
        })
        .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id)),
    })).filter(g => g.items.length > 0)
  }, [regions, graph])

  // Compute total height from groupedTreemap: each group row 80-200px
  const totalH = useMemo(() => {
    if (groups.length === 0) return 0
    const MIN_ROW_H = 80, MAX_ROW_H = 200
    const totalW = groups.reduce((s, g) => s + g.items.reduce((ss, it) => ss + it.weight, 0), 0) || 1
    return groups.reduce((s, g) => {
      const raw = (g.items.reduce((ss, it) => ss + it.weight, 0) / totalW) * (groups.length * 140)
      return s + Math.max(MIN_ROW_H, Math.min(MAX_ROW_H, raw))
    }, 0)
  }, [groups])

  const rects = useMemo(() => groupedTreemap(groups, CANVAS_W, Math.max(totalH, 300)), [groups, totalH])

  const themesById = useMemo(
    () => new Map([...graph.nodes.values()].filter(e => e.type === 'theme').map(e => [e.id, e])),
    [graph],
  )
  const holdingsById = useMemo(
    () => new Map([...graph.nodes.values()].filter(e => e.type === 'holding').map(e => [e.id, e])),
    [graph],
  )

  // Group rects by groupId so we can draw group headers
  const byGroup = useMemo(() => {
    const map = new Map<string, TreemapGroupRect[]>()
    for (const r of rects) {
      if (!map.has(r.groupId)) map.set(r.groupId, [])
      map.get(r.groupId)!.push(r)
    }
    return map
  }, [rects])

  const canvasH = rects.length > 0
    ? Math.max(...rects.map(r => r.y + r.h)) + 4
    : 300

  return (
    <div className="terrain-view">
      <div className="terrain-canvas-wrap" style={{ overflowX: 'auto' }}>
        <svg
          width={CANVAS_W}
          height={canvasH}
          viewBox={`0 0 ${CANVAS_W} ${canvasH}`}
          className="terrain-svg"
        >
          {/* Group label bands */}
          {groups.map(group => {
            const groupRects = byGroup.get(group.id) ?? []
            if (groupRects.length === 0) return null
            const minY = Math.min(...groupRects.map(r => r.y))
            const maxY = Math.max(...groupRects.map(r => r.y + r.h))
            return (
              <text
                key={`glabel-${group.id}`}
                x={6}
                y={minY + 13}
                fontSize={10}
                fill="var(--text-muted)"
                fontWeight={600}
                letterSpacing={1.2}
                style={{ textTransform: 'uppercase' }}
              >
                {group.label}
              </text>
            )
          })}

          {/* Theme blocks */}
          {rects.map(r => {
            const theme = themesById.get(r.id)
            if (!theme) return null
            const hist = themeConsensusHistory[r.id] ?? []
            const momentum = classifyMomentum(hist, theme.type === 'theme' ? theme.status : 'established')
            const color = MOMENTUM_COLOR[momentum]
            const arrow = MOMENTUM_ARROW[momentum]
            const isForming = momentum === 'emerging'
            const isSelected = selectedId === r.id

            // Neighbor holdings (tickers)
            const holderTickers = getNeighbors(graph, r.id)
              .filter(n => n.entity.type === 'holding')
              .slice(0, 3)
              .map(n => {
                const h = holdingsById.get(n.nodeId)
                return h && h.type === 'holding' ? h.ticker : ''
              })
              .filter(Boolean)

            const PAD = 2
            const innerX = r.x + PAD
            const innerY = r.y + PAD
            const innerW = Math.max(r.w - PAD * 2, 1)
            const innerH = Math.max(r.h - PAD * 2, 1)

            return (
              <g
                key={r.id}
                className="terrain-block"
                onClick={() => setSelectedId(prev => prev === r.id ? null : r.id)}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  x={innerX} y={innerY} width={innerW} height={innerH}
                  rx={4}
                  fill={isSelected ? 'rgba(96,165,250,0.12)' : 'var(--bg-panel)'}
                  stroke={isForming ? color : (isSelected ? 'var(--accent-blue)' : 'var(--border-subtle)')}
                  strokeWidth={isForming || isSelected ? 1.5 : 1}
                  strokeDasharray={isForming ? '4 3' : undefined}
                />
                {innerW > 60 && innerH > 28 && (
                  <>
                    <text x={innerX + 8} y={innerY + 16} fontSize={11} fill="var(--text-primary)" fontWeight={500}>
                      {theme.label.length > 22 ? theme.label.slice(0, 20) + '…' : theme.label}
                    </text>
                    <text x={innerX + 8} y={innerY + 28} fontSize={10} fill={color}>
                      {arrow} {theme.consensusShift > 0 ? '+' : ''}{theme.consensusShift.toFixed(1)}
                    </text>
                    {holderTickers.length > 0 && innerH > 48 && (
                      <text x={innerX + 8} y={innerY + 42} fontSize={9} fill="var(--text-muted)">
                        {holderTickers.join(' · ')}
                      </text>
                    )}
                  </>
                )}
              </g>
            )
          })}
        </svg>
      </div>

      {selectedId && (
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
