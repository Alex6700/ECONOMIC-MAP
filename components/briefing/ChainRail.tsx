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
// Fixed internal coordinate system: both the SVG underlay and the DOM chips are
// positioned in the same RAIL_WIDTH × RAIL_HEIGHT pixel space, 1:1 (no viewBox
// scaling) — otherwise connectors and chips drift apart.
const RAIL_WIDTH = 800
const RAIL_HEIGHT = 250
const CENTER_Y = 110

// Column widths per section
const COL_SOURCE_W = 190
const COL_THEME_W = 160
const COL_IMPACT_W = 190

// Chip heights (fixed — connector anchors depend on them)
const VOICE_CHIP_H = 96
const THEME_CHIP_H = 68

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

// Trailing consecutive holdings form the IMPACT group; everything before them
// is the sequential part of the chain (voice → theme → theme …).
function findImpactStart(chain: ThesisValidationSignal['chain']): number {
  let impactStart = chain.length
  while (impactStart > 1 && chain[impactStart - 1].type === 'holding') impactStart--
  return impactStart
}

function computeColumns(signal: ThesisValidationSignal): Column[] {
  const chain = signal.chain
  const cols: Column[] = []
  const impactStart = findImpactStart(chain)

  // SOURCE column: first step (always voice), anchored at the left edge
  cols.push({
    x: 0,
    width: COL_SOURCE_W,
    label: 'SOURCE',
    steps: [{ stepIdx: 0, y: CENTER_Y }],
  })

  // Sequential middle steps get one column each, evenly distributed in the span
  // between SOURCE's right edge and IMPACT's left edge.
  const impactX = RAIL_WIDTH - COL_IMPACT_W
  const span = impactX - COL_SOURCE_W
  const k = impactStart - 1
  const colW = Math.min(COL_THEME_W, k > 0 ? span / k - 12 : COL_THEME_W)
  const gap = k > 0 ? (span - k * colW) / (k + 1) : 0
  for (let i = 1; i < impactStart; i++) {
    cols.push({
      x: COL_SOURCE_W + gap * i + colW * (i - 1),
      width: colW,
      label: '',
      steps: [{ stepIdx: i, y: CENTER_Y }],
    })
  }

  // IMPACT column: trailing holdings stacked top-down, anchored at the right edge
  const impactSteps: Array<{ stepIdx: number; y: number }> = []
  for (let i = impactStart, j = 0; i < chain.length; i++, j++) {
    impactSteps.push({ stepIdx: i, y: HOLD_STEP_Y + j * (HOLD_CHIP_H + 10) })
  }
  cols.push({
    x: impactX,
    width: COL_IMPACT_W,
    label: 'IMPACT',
    steps: impactSteps,
  })

  return cols
}

// Get chip bounds given column and y-position (y = chip center)
function getChipBounds(col: Column, y: number, type: string) {
  if (type === 'voice') {
    return { x: col.x + 4, y: y - VOICE_CHIP_H / 2, w: col.width - 8, h: VOICE_CHIP_H }
  }
  if (type === 'theme') {
    return { x: col.x + 4, y: y - THEME_CHIP_H / 2, w: col.width - 8, h: THEME_CHIP_H }
  }
  // holding: centered horizontally within its column
  return { x: col.x + (col.width - HOLD_CHIP_W) / 2, y: y - HOLD_CHIP_H / 2, w: HOLD_CHIP_W, h: HOLD_CHIP_H }
}

// ── Connector bezier paths ────────────────────────────────────────────────────

interface Connector {
  x1: number; y1: number
  x2: number; y2: number
  cx1: number; cy1: number
  cx2: number; cy2: number
  labelX: number; labelY: number
  anchor: 'middle' | 'end'
  mechText: string       // display label — may be shortened to fit the SVG lane
  mechFullText: string   // full untruncated text — always shown via <title> hover
  pathId: string
}

// Truncates at the last full word boundary within `max` chars — never
// mid-word — per the zero-truncation rule's tooltip exception (§2.5): the SVG
// lane has a hard pixel budget so the on-canvas label may be shortened, but
// the full text is always available via the native <title> tooltip below.
function truncateAtWordBoundary(text: string, max: number): string {
  if (text.length <= max) return text
  const slice = text.slice(0, max)
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace > Math.floor(max * 0.4) ? slice.slice(0, lastSpace) : slice
  return cut.trimEnd() + '…'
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
  const chain = signal.chain
  const impactStart = findImpactStart(chain)
  const lastSeqIdx = impactStart - 1

  // signal.mechanism reads "phrase → phrase → phrase" — segment i is the fallback
  // label for hop i when no explicit edge exists between the two nodes.
  const mechSegs = signal.mechanism.split('→').map(s => s.trim())

  const mechFor = (fromIdx: number, toIdx: number, hopIdx: number, maxLen: number): { display: string; full: string } => {
    const fromNodeId = chain[fromIdx].node
    const toNodeId = chain[toIdx].node
    const edge =
      (graph.edgesBySource.get(fromNodeId) ?? []).find(e => e.target === toNodeId) ??
      (graph.edgesBySource.get(toNodeId) ?? []).find(e => e.target === fromNodeId)
    const full = edge?.mechanismText ?? mechSegs[hopIdx] ?? ''
    return { display: truncateAtWordBoundary(full, maxLen), full }
  }

  const rightEdge = (b: { x: number; y: number; w: number; h: number }) =>
    ({ x: b.x + b.w, y: b.y + b.h / 2 })
  const leftEdge = (b: { x: number; y: number; w: number; h: number }) =>
    ({ x: b.x, y: b.y + b.h / 2 })

  // 1. Sequential hops: voice → theme → theme … (horizontal). Labels float
  //    entirely ABOVE or BELOW the chip band (alternating) — the SVG renders
  //    underneath the chips, so any label inside the band gets hidden by them.
  for (let i = 0; i < lastSeqIdx; i++) {
    const fromInfo = stepPos.get(i)
    const toInfo = stepPos.get(i + 1)
    if (!fromInfo || !toInfo) continue
    const from = rightEdge(getChipBounds(fromInfo.col, fromInfo.y, fromInfo.type))
    const to   = leftEdge(getChipBounds(toInfo.col, toInfo.y, toInfo.type))
    const midX = (from.x + to.x) / 2
    const above = i % 2 === 0
    const mech = mechFor(i, i + 1, i, 52)
    connectors.push({
      x1: from.x, y1: from.y, x2: to.x, y2: to.y,
      cx1: midX, cy1: from.y, cx2: midX, cy2: to.y,
      labelX: midX,
      labelY: above ? CENTER_Y - VOICE_CHIP_H / 2 - 14 : CENTER_Y + VOICE_CHIP_H / 2 + 22,
      anchor: 'middle',
      mechText: mech.display,
      mechFullText: mech.full,
      pathId: `conn-${signal.thesisId}-${i}`,
    })
  }

  // 2. Fan-out: the last sequential node connects to EVERY impact holding in
  //    parallel — they are simultaneous consequences, not a causal sequence.
  //    Labels sit just above each connector's landing point, right-aligned and
  //    truncated to fit the free zone between the last theme column and the
  //    holdings (full text available via <title> tooltip).
  const fanFromInfo = stepPos.get(lastSeqIdx)
  if (fanFromInfo) {
    const fromBounds = getChipBounds(fanFromInfo.col, fanFromInfo.y, fanFromInfo.type)
    const from = rightEdge(fromBounds)
    for (let i = impactStart, j = 0; i < chain.length; i++, j++) {
      const toInfo = stepPos.get(i)
      if (!toInfo) continue
      const to = leftEdge(getChipBounds(toInfo.col, toInfo.y, toInfo.type))
      const midX = (from.x + to.x) / 2
      // ~5.7px per char at 10px font; keep the label inside [fromBounds right, to.x]
      const fanMaxChars = Math.max(12, Math.floor((to.x - 10 - from.x) / 5.7))
      const mech = mechFor(lastSeqIdx, i, lastSeqIdx + j, fanMaxChars)
      connectors.push({
        x1: from.x, y1: from.y, x2: to.x, y2: to.y,
        cx1: midX, cy1: from.y, cx2: midX, cy2: to.y,
        labelX: to.x - 8,
        labelY: to.y - 14,
        anchor: 'end',
        mechText: mech.display,
        mechFullText: mech.full,
        pathId: `conn-${signal.thesisId}-fan-${j}`,
      })
    }
  }

  return connectors
}

// ── ChainRail component ───────────────────────────────────────────────────────

export default function ChainRail({ signal, graph, onChipClick }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const cols = useMemo(() => computeColumns(signal), [signal])
  const connectors = useMemo(() => computeConnectors(signal, cols, graph), [signal, cols, graph])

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
    <div className="chain-rail-container" style={{ width: RAIL_WIDTH, height: RAIL_HEIGHT, margin: '12px auto' }}>
      {/* SVG underlay for connectors — same pixel space as the chips, 1:1, no scaling */}
      <svg
        ref={svgRef}
        className="chain-rail-svg"
        width={RAIL_WIDTH}
        height={RAIL_HEIGHT}
        viewBox={`0 0 ${RAIL_WIDTH} ${RAIL_HEIGHT}`}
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
              textAnchor={c.anchor}
              fontSize="10"
              fill="#94a3b8"
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              <title>{c.mechFullText}</title>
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
                      height: bounds.h,
                      overflow: 'hidden',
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
                      height: bounds.h,
                      overflow: 'hidden',
                      borderColor: statusColor + '44',
                    }}
                    onClick={() => onChipClick(step.node)}
                    title={t.label}
                  >
                    <div className="cr-theme-label">{t.label}</div>
                    <div className="cr-theme-meta-row">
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
                title={thesisTitle}
              >
                <div className="cr-thesis-title" style={{ fontSize: 10 }}>
                  {truncateAtWordBoundary(thesisTitle, 36)}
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
