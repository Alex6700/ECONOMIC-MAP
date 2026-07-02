'use client'

import { useEffect, useRef, useMemo } from 'react'
import type { ThesisValidationSignal, Voice, Theme, Instrument, Thesis, EngineGraph } from '@/lib/engine/types'
import { themeConsensusHistory } from '@/lib/data/history'
import { thesisEvidenceHistory } from '@/lib/data/history'
import Sparkline from '@/components/shared/Sparkline'
import StatusPill from '@/components/shared/StatusPill'

interface Props {
  signal: ThesisValidationSignal
  graph: EngineGraph
  onChipClick: (nodeId: string) => void
}

// ── Layout constants ──────────────────────────────────────────────────────────
const RAIL_HEIGHT = 250
const CENTER_Y = 110
const NODE_SPREAD = 34

// Column widths per section
const COL_SOURCE_W = 190
const COL_THEME_W = 160
const COL_IMPACT_W = 190

// Holding chip sizes
const HOLD_CHIP_H = 38
const HOLD_CHIP_W = 80
const HOLD_STEP_Y = 56

// Thesis chip
const THESIS_Y = 196
const THESIS_H = 40

const STATUS_COLORS: Record<string, string> = {
  forming:     '#fb923c',
  building:    '#60a5fa',
  established: '#34d399',
  fading:      '#94a3b8',
}

const SIGNAL_STATUS_COLORS: Record<string, string> = {
  validated:  '#34d399',
  challenged: '#f87171',
  neutral:    '#94a3b8',
}

// ── Column layout computation ─────────────────────────────────────────────────

interface Column {
  x: number
  width: number
  label: string
  steps: Array<{ stepIdx: number; y: number }>
}

function computeColumns(signal: ThesisValidationSignal): Column[] {
  const chain = signal.chain
  const cols: Column[] = []

  // SOURCE column: first step (always voice)
  cols.push({
    x: 0,
    width: COL_SOURCE_W,
    label: 'SOURCE',
    steps: [{ stepIdx: 0, y: CENTER_Y }],
  })

  // Intermediate theme columns (steps 1..n-2 if they are themes, or holdings)
  const intermediateSteps = chain.slice(1, chain.length - 1)
  // Group holdings at end into IMPACT column; themes get their own column
  const themeSteps: number[] = []
  const impactHoldingSteps: number[] = []

  for (let i = 0; i < intermediateSteps.length; i++) {
    const step = intermediateSteps[i]
    if (step.type === 'theme') {
      themeSteps.push(i + 1) // original index in chain
    } else {
      impactHoldingSteps.push(i + 1)
    }
  }
  // Last step always goes to IMPACT column
  const lastIdx = chain.length - 1
  const lastStep = chain[lastIdx]

  // Build theme columns
  let currentX = COL_SOURCE_W
  for (const stepIdx of themeSteps) {
    cols.push({
      x: currentX,
      width: COL_THEME_W,
      label: '',
      steps: [{ stepIdx, y: CENTER_Y }],
    })
    currentX += COL_THEME_W
  }

  // IMPACT column: remaining holding steps + last step
  const allImpactSteps = [...impactHoldingSteps]
  if (!allImpactSteps.includes(lastIdx)) {
    allImpactSteps.push(lastIdx)
  }

  // Y-positions for holdings in impact column
  const holdingSteps = allImpactSteps.filter(i => chain[i].type === ('holding' as string))
  const holdingYs = holdingSteps.map((_, i) => HOLD_STEP_Y + i * (HOLD_CHIP_H + 10))

  const impactColSteps = allImpactSteps.map((stepIdx, i) => ({
    stepIdx,
    y: holdingYs[i] ?? CENTER_Y,
  }))

  cols.push({
    x: currentX,
    width: COL_IMPACT_W,
    label: 'IMPACT',
    steps: impactColSteps,
  })

  return cols
}

// Get chip bounds given column and y-position
function getChipBounds(col: Column, y: number, type: string) {
  if (type === 'voice') {
    return { x: col.x + 4, y: y - 38, w: col.width - 8, h: 76 }
  }
  if (type === 'theme') {
    return { x: col.x + 4, y: y - 32, w: col.width - 8, h: 64 }
  }
  // holding or thesis
  return { x: col.x + 4, y: y - 19, w: HOLD_CHIP_W, h: HOLD_CHIP_H }
}

// ── Connector bezier paths ────────────────────────────────────────────────────

interface Connector {
  x1: number; y1: number
  x2: number; y2: number
  cx1: number; cy1: number
  cx2: number; cy2: number
  labelX: number; labelY: number
  above: boolean
  mechText: string
  pathId: string
}

// Build a flat map: stepIdx → { col, y, type }
function buildStepPositions(cols: Column[], chain: ThesisValidationSignal['chain']) {
  const pos = new Map<number, { col: Column; y: number; type: string }>()
  for (const col of cols) {
    for (const step of col.steps) {
      pos.set(step.stepIdx, { col, y: step.y, type: chain[step.stepIdx].type })
    }
  }
  return pos
}

function computeConnectors(
  signal: ThesisValidationSignal,
  cols: Column[],
  graph: EngineGraph,
): Connector[] {
  const connectors: Connector[] = []
  const stepPos = buildStepPositions(cols, signal.chain)

  // Connect each consecutive pair of chain steps
  for (let i = 0; i < signal.chain.length - 1; i++) {
    const fromInfo = stepPos.get(i)
    const toInfo = stepPos.get(i + 1)
    if (!fromInfo || !toInfo) continue

    const fromBounds = getChipBounds(fromInfo.col, fromInfo.y, fromInfo.type)
    const toBounds   = getChipBounds(toInfo.col,   toInfo.y,   toInfo.type)

    // For same-column or close horizontal distance: connect bottom→top
    const fromSameCol = fromInfo.col === toInfo.col
    let x1: number, y1: number, x2: number, y2: number

    if (fromSameCol) {
      // Vertical connector: bottom of from chip → top of to chip
      x1 = fromBounds.x + fromBounds.w / 2
      y1 = fromBounds.y + fromBounds.h
      x2 = toBounds.x + toBounds.w / 2
      y2 = toBounds.y
    } else {
      // Horizontal connector: right midpoint → left midpoint
      x1 = fromBounds.x + fromBounds.w
      y1 = fromBounds.y + fromBounds.h / 2
      x2 = toBounds.x
      y2 = toBounds.y + toBounds.h / 2
    }

    const midX = (x1 + x2) / 2
    const above = i % 2 === 0

    // Get mechanism text from edges
    const fromNodeId = signal.chain[i].node
    const toNodeId = signal.chain[i + 1].node
    let mechText = signal.mechanism
    const edgesFrom = graph.edgesBySource.get(fromNodeId) ?? []
    const edge = edgesFrom.find(e => e.target === toNodeId)
    if (edge) mechText = edge.mechanismText
    if (mechText.length > 44) mechText = mechText.slice(0, 41) + '…'

    const labelX = fromSameCol ? x1 + 30 : midX
    const labelY = fromSameCol
      ? (y1 + y2) / 2
      : (above ? Math.min(y1, y2) - 8 : Math.max(y1, y2) + 16)

    connectors.push({
      x1, y1, x2, y2,
      cx1: midX, cy1: y1,
      cx2: midX, cy2: y2,
      labelX,
      labelY,
      above,
      mechText,
      pathId: `conn-${signal.thesisId}-${i}`,
    })
  }

  return connectors
}

// ── ChainRail component ───────────────────────────────────────────────────────

export default function ChainRail({ signal, graph, onChipClick }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const cols = useMemo(() => computeColumns(signal), [signal])
  const connectors = useMemo(() => computeConnectors(signal, cols, graph), [signal, cols, graph])

  const totalWidth = cols.reduce((sum, c) => sum + c.width, 0)
  const statusColor = SIGNAL_STATUS_COLORS[signal.status] ?? '#94a3b8'

  // Animate draw-on on expand
  useEffect(() => {
    if (!svgRef.current) return
    const paths = svgRef.current.querySelectorAll('.cr-connector-path')
    paths.forEach((path, i) => {
      const el = path as SVGPathElement
      const len = el.getTotalLength()
      el.style.strokeDasharray = String(len)
      el.style.strokeDashoffset = String(len)
      el.style.transition = 'none'
      // Stagger per hop
      requestAnimationFrame(() => {
        el.style.transition = `stroke-dashoffset 500ms ease ${i * 120}ms`
        el.style.strokeDashoffset = '0'
      })
    })
  }, [signal.thesisId])

  // Get thesis data for thesis chip
  const thesisEntity = graph.nodes.get(signal.thesisId)
  const thesisHistory = thesisEvidenceHistory[signal.thesisId]
  const thesisCurrent = thesisHistory ? thesisHistory[thesisHistory.length - 1].value : 0
  const thesisPrev = thesisHistory && thesisHistory.length >= 2 ? thesisHistory[thesisHistory.length - 2].value : 0
  const thesisDelta = Math.round((thesisCurrent - thesisPrev) * 100)
  const thesisDeltaStr = thesisDelta >= 0 ? `+${thesisDelta}pts` : `${thesisDelta}pts`
  const thesisTitle = thesisEntity?.type === 'thesis' ? thesisEntity.title : signal.thesisId

  // Get impactCol
  const impactCol = cols[cols.length - 1]

  return (
    <div className="chain-rail-container" style={{ width: '100%', height: RAIL_HEIGHT }}>
      {/* SVG underlay for connectors */}
      <svg
        ref={svgRef}
        className="chain-rail-svg"
        width="100%"
        height={RAIL_HEIGHT}
        viewBox={`0 0 ${totalWidth} ${RAIL_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Arrowhead marker */}
        <defs>
          <marker
            id={`arrow-${signal.thesisId}`}
            markerWidth="5"
            markerHeight="5"
            refX="4"
            refY="2.5"
            orient="auto"
          >
            <polygon
              points="0 0, 5 2.5, 0 5"
              fill={statusColor}
              opacity={0.55}
            />
          </marker>
        </defs>

        {/* Connectors */}
        {connectors.map((c) => (
          <g key={c.pathId}>
            <path
              className="cr-connector-path"
              d={`M ${c.x1} ${c.y1} C ${c.cx1} ${c.cy1}, ${c.cx2} ${c.cy2}, ${c.x2} ${c.y2}`}
              fill="none"
              stroke={statusColor}
              strokeOpacity={0.55}
              strokeWidth={1.5}
              markerEnd={`url(#arrow-${signal.thesisId})`}
            />
            <text
              x={c.labelX}
              y={c.labelY}
              textAnchor="middle"
              fontSize="10"
              fill="#94a3b8"
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              <title>{c.mechText}</title>
              {c.mechText}
            </text>
          </g>
        ))}
      </svg>

      {/* Chips overlay */}
      <div className="chain-rail-chips">
        {cols.map((col, ci) => (
          <div key={ci}>
            {/* Column label */}
            {col.label && (
              <span
                className="cr-col-label"
                style={{ left: col.x + 6 }}
              >
                {col.label}
              </span>
            )}
            {ci === 0 && (
              <span className="cr-col-label" style={{ left: col.x + 6 }}>SOURCE</span>
            )}

            {col.steps.map(({ stepIdx, y }) => {
              const step = signal.chain[stepIdx]
              const entity = graph.nodes.get(step.node)

              if (!entity) return null

              if (entity.type === 'voice') {
                const v = entity as Voice
                const bounds = getChipBounds(col, y, 'voice')
                return (
                  <div
                    key={stepIdx}
                    className="cr-chip cr-voice-chip"
                    style={{
                      left: bounds.x,
                      top: bounds.y,
                      width: bounds.w,
                      borderColor: v.avatarColor + '55',
                    }}
                    onClick={() => onChipClick(step.node)}
                    title={v.speaker}
                  >
                    <div className="cr-voice-chip-inner">
                      <div
                        className="cr-voice-avatar"
                        style={{ backgroundColor: v.avatarColor + '33', color: v.avatarColor }}
                      >
                        {v.avatarInitials}
                      </div>
                      <div>
                        <div className="cr-voice-name">{v.speaker}</div>
                        <div className="cr-voice-role">{v.role} · {v.company}</div>
                      </div>
                    </div>
                    <div className="cr-voice-quote">{v.quote}</div>
                  </div>
                )
              }

              if (entity.type === 'theme') {
                const t = entity as Theme
                const bounds = getChipBounds(col, y, 'theme')
                const history = themeConsensusHistory[t.id]
                const sparkValues = history ? history.map(p => p.value) : []
                const statusColor = STATUS_COLORS[t.status] ?? '#94a3b8'

                return (
                  <div
                    key={stepIdx}
                    className="cr-chip cr-theme-chip"
                    style={{
                      left: bounds.x,
                      top: bounds.y,
                      width: bounds.w,
                      borderColor: statusColor + '44',
                    }}
                    onClick={() => onChipClick(step.node)}
                    title={t.label}
                  >
                    <div className="cr-theme-label">{t.label}</div>
                    <StatusPill status={t.status} />
                    {t.conflictScore > 50 && (
                      <span className="cr-conflict-icon" title="Contested — conflicting voices">⚠</span>
                    )}
                    {sparkValues.length >= 2 && (
                      <Sparkline
                        values={sparkValues}
                        width={44}
                        height={14}
                        color={statusColor}
                      />
                    )}
                  </div>
                )
              }

              if (entity.type === 'holding') {
                const h = entity as Instrument
                const dirInfo = signal.affectedHoldings.find(ah => ah.id === h.id)
                const dir = dirInfo?.direction ?? 'watch'
                const dirColor = dir === 'up' ? '#34d399' : dir === 'down' ? '#f87171' : '#fbbf24'
                const bounds = getChipBounds(col, y, 'holding')

                return (
                  <div
                    key={stepIdx}
                    className="cr-chip cr-holding-chip"
                    style={{
                      left: bounds.x,
                      top: bounds.y,
                      width: bounds.w,
                      height: bounds.h,
                      borderColor: dirColor + '55',
                    }}
                    onClick={() => onChipClick(step.node)}
                  >
                    <span className="cr-holding-ticker" style={{ color: dirColor }}>
                      {h.ticker}
                    </span>
                    {h.inPortfolio && (
                      <div className="cr-holding-yours">
                        <span className="cr-holding-dot" />
                        yours
                      </div>
                    )}
                  </div>
                )
              }

              return null
            })}

            {/* Thesis chip — bottom of impact column */}
            {ci === cols.length - 1 && (
              <div
                className="cr-chip cr-thesis-chip"
                style={{
                  left: impactCol.x + 4,
                  top: THESIS_Y,
                  width: impactCol.width - 8,
                  height: THESIS_H,
                  borderColor: statusColor + '44',
                }}
                onClick={() => onChipClick(signal.thesisId)}
              >
                <div className="cr-thesis-title" style={{ fontSize: 10 }}>
                  {thesisTitle.length > 36 ? thesisTitle.slice(0, 33) + '…' : thesisTitle}
                </div>
                <div className="cr-thesis-evidence-track">
                  <div
                    className="cr-thesis-evidence-fill"
                    style={{ width: `${Math.round(thesisCurrent * 100)}%`, background: statusColor }}
                  />
                  <div
                    className="cr-thesis-evidence-prev"
                    style={{ left: `${Math.round(thesisPrev * 100)}%` }}
                  />
                </div>
                <span
                  className="cr-thesis-delta"
                  style={{ color: thesisDelta >= 0 ? '#34d399' : '#f87171' }}
                >
                  {thesisDeltaStr}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
