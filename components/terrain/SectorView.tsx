'use client'

import { useMemo, useState } from 'react'
import type { EngineGraph, Instrument } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { buildRegionDefs } from '@/lib/engine/mapLayout'
import { groupedTreemap, treemap } from '@/lib/engine/treemap'
import EvidenceStrip from '@/components/shared/EvidenceStrip'

interface Props {
  graph: EngineGraph
  metrics: GraphMetrics
}

const CANVAS_W = 960
const CANVAS_H = 480

function exposureColor(exposure: number): string {
  if (exposure >= 0.65) return 'rgba(52,211,153,0.15)'
  if (exposure >= 0.35) return 'var(--bg-panel)'
  return 'rgba(248,113,113,0.1)'
}

function exposureBorder(exposure: number): string {
  if (exposure >= 0.65) return 'rgba(52,211,153,0.5)'
  if (exposure >= 0.35) return 'var(--border-subtle)'
  return 'rgba(248,113,113,0.4)'
}

export default function SectorView({ graph, metrics }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const holdingsById = useMemo(
    () => new Map([...graph.nodes.values()].filter((e): e is Instrument => e.type === 'holding').map(e => [e.id, e])),
    [graph],
  )

  const regions = useMemo(() => buildRegionDefs(graph, 'sector'), [graph])

  // Outer groups: sectors, weight = sum of member marketCaps
  const outerGroups = useMemo(() =>
    regions.map(region => ({
      id: region.id,
      label: region.id.toUpperCase(),
      items: region.holdingIds.map(hid => {
        const h = holdingsById.get(hid)
        return { id: hid, weight: h?.marketCap ?? 10 }
      }).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id)),
    })).filter(g => g.items.length > 0),
    [regions, holdingsById],
  )

  // Layout outer groups
  const outerRects = useMemo(() => groupedTreemap(outerGroups, CANVAS_W, CANVAS_H), [outerGroups])

  // For each group, lay out holdings within the group rect
  const holdingRects = useMemo(() => {
    const result: Array<{
      hid: string; x: number; y: number; w: number; h: number
      sector: string; exposure: number
    }> = []

    // Build group rect bounds
    const groupBounds = new Map<string, { x: number; y: number; w: number; h: number }>()
    for (const r of outerRects) {
      const cur = groupBounds.get(r.groupId)
      if (!cur) {
        groupBounds.set(r.groupId, { x: r.x, y: r.y, w: r.x + r.w, h: r.y + r.h })
      } else {
        groupBounds.set(r.groupId, {
          x: Math.min(cur.x, r.x), y: Math.min(cur.y, r.y),
          w: Math.max(cur.w, r.x + r.w), h: Math.max(cur.h, r.y + r.h),
        })
      }
    }

    for (const group of outerGroups) {
      const bounds = groupBounds.get(group.id)
      if (!bounds) continue
      const gw = bounds.w - bounds.x
      const gh = bounds.h - bounds.y
      const HEADER_H = 20

      const innerRects = treemap(group.items, gw, Math.max(gh - HEADER_H, 20))
      for (const r of innerRects) {
        const h = holdingsById.get(r.id)
        const exposure = metrics.thematicExposure?.get(r.id) ?? 0
        result.push({
          hid: r.id,
          x: bounds.x + r.x,
          y: bounds.y + HEADER_H + r.y,
          w: r.w, h: r.h,
          sector: group.id,
          exposure,
        })
      }
    }
    return result
  }, [outerGroups, outerRects, holdingsById, metrics])

  // Compute unique sector bounds for labels
  const sectorLabels = useMemo(() => {
    const sectorMinY = new Map<string, { x: number; y: number; w: number }>()
    for (const r of outerRects) {
      const cur = sectorMinY.get(r.groupId)
      if (!cur || r.y < cur.y) {
        sectorMinY.set(r.groupId, { x: r.x, y: r.y, w: r.w })
      }
    }
    // Also compute sector total width
    const sectorX = new Map<string, number>()
    const sectorW = new Map<string, number>()
    for (const r of outerRects) {
      const minX = sectorX.get(r.groupId)
      if (minX === undefined || r.x < minX) sectorX.set(r.groupId, r.x)
      const maxX = (sectorX.get(r.groupId) ?? 0) + (sectorW.get(r.groupId) ?? 0)
      if (r.x + r.w > maxX) sectorW.set(r.groupId, r.x + r.w - (sectorX.get(r.groupId) ?? 0))
    }
    return [...sectorMinY.entries()].map(([id, pos]) => ({
      id, x: sectorX.get(id) ?? pos.x, y: pos.y, w: sectorW.get(id) ?? pos.w,
    }))
  }, [outerRects])

  return (
    <div className="terrain-view">
      <div className="terrain-canvas-wrap" style={{ overflowX: 'auto' }}>
        <svg width={CANVAS_W} height={CANVAS_H} viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`} className="terrain-svg">
          {/* Sector group backgrounds + labels */}
          {sectorLabels.map(s => (
            <g key={`sector-${s.id}`}>
              <text x={s.x + 6} y={s.y + 14} fontSize={10} fill="var(--text-muted)" fontWeight={600} letterSpacing={1}>
                {s.id.toUpperCase()}
              </text>
            </g>
          ))}

          {/* Holding blocks */}
          {holdingRects.map(r => {
            const h = holdingsById.get(r.hid)
            if (!h) return null
            const isSelected = selectedId === r.hid
            const PAD = 2

            return (
              <g
                key={r.hid}
                className="terrain-block"
                onClick={() => setSelectedId(prev => prev === r.hid ? null : r.hid)}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  x={r.x + PAD} y={r.y + PAD}
                  width={Math.max(r.w - PAD * 2, 1)} height={Math.max(r.h - PAD * 2, 1)}
                  rx={3}
                  fill={isSelected ? 'rgba(96,165,250,0.15)' : exposureColor(r.exposure)}
                  stroke={isSelected ? 'var(--accent-blue)' : exposureBorder(r.exposure)}
                  strokeWidth={isSelected ? 1.5 : 1}
                />
                {r.w > 50 && r.h > 22 && (
                  <text
                    x={r.x + PAD + 6} y={r.y + PAD + 15}
                    fontSize={Math.min(13, r.w / 5)}
                    fill="var(--text-primary)" fontWeight={600}
                  >
                    {h.ticker}
                  </text>
                )}
                {r.w > 70 && r.h > 36 && (
                  <text x={r.x + PAD + 6} y={r.y + PAD + 27} fontSize={9} fill="var(--text-muted)">
                    ${h.marketCap ? (h.marketCap >= 1000 ? (h.marketCap / 1000).toFixed(1) + 'T' : h.marketCap + 'B') : '—'}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>

      <div className="terrain-legend">
        <span className="terrain-legend-item" style={{ color: 'var(--accent-green)' }}>&#9632; High thematic exposure (&ge;65%)</span>
        <span className="terrain-legend-item" style={{ color: 'var(--text-muted)' }}>&#9632; Moderate</span>
        <span className="terrain-legend-item" style={{ color: '#f87171' }}>&#9632; Low thematic exposure (&lt;35%)</span>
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
