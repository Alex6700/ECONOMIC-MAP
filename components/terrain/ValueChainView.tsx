'use client'

import { useMemo, useState } from 'react'
import type { EngineGraph, Instrument, Theme } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { buildRegionDefs, VALUE_CHAIN_STAGE_ORDER, type ValueChainStage } from '@/lib/engine/mapLayout'
import EvidenceStrip from '@/components/shared/EvidenceStrip'

interface Props {
  graph: EngineGraph
  metrics: GraphMetrics
}

const SVG_W = 960
const COL_W = 220
const COL_PAD = 20
const NODE_H = 36
const NODE_W = 160
const NODE_GAP = 12
const TOP_PAD = 48
const STAGE_LABEL_Y = 28

function colCenterX(stageIndex: number): number {
  return stageIndex * (COL_W + COL_PAD) + COL_W / 2 + 10
}

function nodeY(slotIndex: number): number {
  return TOP_PAD + slotIndex * (NODE_H + NODE_GAP)
}

export default function ValueChainView({ graph, metrics }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const holdingsById = useMemo(
    () => new Map([...graph.nodes.values()].filter((e): e is Instrument => e.type === 'holding').map(e => [e.id, e])),
    [graph],
  )
  const themesById = useMemo(
    () => new Map([...graph.nodes.values()].filter((e): e is Theme => e.type === 'theme').map(e => [e.id, e])),
    [graph],
  )

  const regions = useMemo(() => buildRegionDefs(graph, 'valueChain'), [graph])

  // Stage -> sorted holding IDs
  const stageMap = useMemo(() => {
    const map = new Map<ValueChainStage, string[]>()
    for (const region of regions) {
      const stage = region.id as ValueChainStage
      // Sort by id for determinism
      map.set(stage, [...region.holdingIds].sort())
    }
    return map
  }, [regions])

  // Build node positions: (holdingId -> {cx, cy, stageIndex, slotIndex})
  const nodePos = useMemo(() => {
    const pos = new Map<string, { cx: number; cy: number }>()
    VALUE_CHAIN_STAGE_ORDER.forEach((stage, si) => {
      const ids = stageMap.get(stage) ?? []
      ids.forEach((hid, slot) => {
        pos.set(hid, {
          cx: colCenterX(si),
          cy: nodeY(slot) + NODE_H / 2,
        })
      })
    })
    return pos
  }, [stageMap])

  // Build real edges: for each pair of holdings in adjacent stages,
  // find 1-hop theme intermediaries connecting them via graph edges.
  const connectors = useMemo(() => {
    const result: Array<{
      fromId: string; toId: string
      themeLabel: string
      strength: number
    }> = []

    const stageOf = new Map<string, number>()
    VALUE_CHAIN_STAGE_ORDER.forEach((stage, si) => {
      for (const hid of (stageMap.get(stage) ?? [])) stageOf.set(hid, si)
    })

    // For each theme, gather all holdings connected to it
    for (const [themeId, theme] of themesById) {
      const connectedHoldings = graph.edges
        .filter(e => (e.source === themeId || e.target === themeId))
        .map(e => e.source === themeId ? e.target : e.source)
        .filter(id => holdingsById.has(id))

      // For every pair of holdings connected via this theme in different stages, draw an edge
      for (let i = 0; i < connectedHoldings.length; i++) {
        for (let j = i + 1; j < connectedHoldings.length; j++) {
          const a = connectedHoldings[i], b = connectedHoldings[j]
          const si = stageOf.get(a), sj = stageOf.get(b)
          if (si === undefined || sj === undefined || si === sj) continue
          // Only adjacent stages (or span of 1 gap) for readability
          if (Math.abs(si - sj) > 2) continue
          const fromId = si < sj ? a : b
          const toId = si < sj ? b : a
          const edgesA = [...(graph.edgesBySource.get(themeId) ?? []), ...(graph.edgesByTarget.get(themeId) ?? [])]
          const strength = Math.max(
            ...edgesA.filter(e => e.source === a || e.target === a || e.source === b || e.target === b).map(e => e.strength),
            0.3,
          )
          // Dedup: one connector per (fromId, toId, themeId) triple
          const key = `${fromId}|${toId}|${themeId}`
          if (!result.find(r => `${r.fromId}|${r.toId}|${r.themeLabel}` === key)) {
            result.push({ fromId, toId, themeLabel: theme.label, strength })
          }
        }
      }
    }
    return result
  }, [stageMap, themesById, holdingsById, graph])

  const svgH = useMemo(() => {
    let maxSlots = 0
    VALUE_CHAIN_STAGE_ORDER.forEach(stage => {
      const count = (stageMap.get(stage) ?? []).length
      if (count > maxSlots) maxSlots = count
    })
    return TOP_PAD + maxSlots * (NODE_H + NODE_GAP) + 40
  }, [stageMap])

  return (
    <div className="terrain-view">
      <div className="terrain-canvas-wrap" style={{ overflowX: 'auto' }}>
        <svg width={SVG_W} height={svgH} viewBox={`0 0 ${SVG_W} ${svgH}`} className="terrain-svg">
          {/* Stage column headers */}
          {VALUE_CHAIN_STAGE_ORDER.map((stage, si) => (
            <g key={stage}>
              <text
                x={colCenterX(si)} y={STAGE_LABEL_Y}
                textAnchor="middle" fontSize={11} fill="var(--text-muted)" fontWeight={600} letterSpacing={1}
              >
                {stage.toUpperCase()}
              </text>
              {/* Column divider line */}
              <line
                x1={colCenterX(si) - COL_W / 2 + 8}
                y1={TOP_PAD - 8}
                x2={colCenterX(si) - COL_W / 2 + 8}
                y2={svgH - 20}
                stroke="var(--border-subtle)" strokeWidth={1} strokeDasharray="3 4"
              />
            </g>
          ))}

          {/* Connector bezier curves */}
          {connectors.map((conn, ci) => {
            const from = nodePos.get(conn.fromId)
            const to = nodePos.get(conn.toId)
            if (!from || !to) return null
            const mx = (from.cx + to.cx) / 2
            const midY = (from.cy + to.cy) / 2
            const d = `M ${from.cx + NODE_W / 2} ${from.cy} C ${mx} ${from.cy}, ${mx} ${to.cy}, ${to.cx - NODE_W / 2} ${to.cy}`
            const strokeW = Math.max(1, conn.strength * 3)

            return (
              <g key={`conn-${ci}`}>
                <path
                  d={d}
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth={strokeW + 2}
                  opacity={0.3}
                />
                <path
                  d={d}
                  fill="none"
                  stroke="var(--accent-blue)"
                  strokeWidth={strokeW}
                  opacity={0.6}
                />
                {/* Theme label on connector */}
                <text
                  x={mx} y={midY - 4}
                  textAnchor="middle" fontSize={9}
                  fill="var(--text-muted)"
                >
                  {conn.themeLabel.length > 20 ? conn.themeLabel.slice(0, 18) + '…' : conn.themeLabel}
                </text>
              </g>
            )
          })}

          {/* Holding nodes */}
          {VALUE_CHAIN_STAGE_ORDER.map((stage, si) =>
            (stageMap.get(stage) ?? []).map((hid, slot) => {
              const h = holdingsById.get(hid)
              if (!h) return null
              const cx = colCenterX(si)
              const cy = nodeY(slot) + NODE_H / 2
              const x = cx - NODE_W / 2
              const y = cy - NODE_H / 2
              const isSelected = selectedId === hid

              return (
                <g
                  key={hid}
                  className="terrain-block"
                  onClick={() => setSelectedId(prev => prev === hid ? null : hid)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={x} y={y} width={NODE_W} height={NODE_H}
                    rx={6}
                    fill={isSelected ? 'rgba(96,165,250,0.15)' : 'var(--bg-panel)'}
                    stroke={isSelected ? 'var(--accent-blue)' : 'var(--border)'}
                    strokeWidth={isSelected ? 1.5 : 1}
                  />
                  <text x={cx} y={cy - 3} textAnchor="middle" fontSize={12} fill="var(--text-primary)" fontWeight={600}>
                    {h.ticker}
                  </text>
                  <text x={cx} y={cy + 11} textAnchor="middle" fontSize={9} fill="var(--text-muted)">
                    {h.name.length > 18 ? h.name.slice(0, 16) + '…' : h.name}
                  </text>
                </g>
              )
            })
          )}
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
