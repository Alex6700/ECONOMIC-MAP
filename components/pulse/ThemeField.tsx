'use client'

// ─── Pulse theme field (V2_SPEC.md §2.3) ──────────────────────────────────────
//
// A deterministic CSS grid of theme cards — NOT a canvas/force layout.
// Populated from `themes` filtered to those connected (direct or 1-hop) to a
// portfolio holding OR appearing in the current date range's ranked signals,
// ranked by distance.ts's themeIntensity() descending. Clicking a card
// expands the shared EvidenceDrilldown INLINE below it (grid-column: 1 / -1),
// never a side panel.

import { useMemo, useState } from 'react'
import type { EngineGraph, Instrument, Theme, ThesisValidationSignal } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { getNeighbors, getPortfolioSubgraph } from '@/lib/engine/graph'
import { themeIntensity, classifyMomentum, type Momentum } from '@/lib/engine/distance'
import { buildChorus } from '@/lib/engine/chorus'
import { themes as allThemes } from '@/lib/data/seed'
import { themeConsensusHistory } from '@/lib/data/history'
import Sparkline from '@/components/shared/Sparkline'
import EvidenceDrilldown from '@/components/shared/EvidenceDrilldown'

interface Props {
  graph: EngineGraph
  metrics: GraphMetrics
  signalsInRange: ThesisValidationSignal[]
  timeCursor: { fy: number; fq: number } | null
  portfolioFocusOn: boolean
}

interface ImpactChip {
  ticker: string
  direction: 'up' | 'down' | 'watch'
}

const MOMENTUM_META: Record<Momentum, { label: string; arrow: string; color: string }> = {
  heating: { label: 'Heating', arrow: '▲', color: '#f97316' },
  cooling: { label: 'Cooling', arrow: '▼', color: '#60a5fa' },
  stable: { label: 'Stable', arrow: '—', color: '#94a3b8' },
  emerging: { label: 'Emerging', arrow: '◆', color: '#fbbf24' },
}

// Portfolio-impact footer chip: which held instruments does this theme touch,
// and which way does the theme's current move push them. Direction is a
// simple sign-combination of the theme's consensusShift and the connecting
// edge's sign — positive edge + rising theme = tailwind (up); negative edge
// (EXPOSED_TO) + rising theme = headwind (down); and the mirror image when
// the theme is losing consensus.
function findPortfolioImpact(theme: Theme, graph: EngineGraph): ImpactChip[] {
  const held = getNeighbors(graph, theme.id).filter(
    n => n.entity.type === 'holding' && (n.entity as Instrument).inPortfolio,
  )
  return held.slice(0, 4).map(n => {
    const h = n.entity as Instrument
    let direction: ImpactChip['direction'] = 'watch'
    if (n.edge.sign === 'positive') direction = theme.consensusShift >= 0 ? 'up' : 'down'
    else if (n.edge.sign === 'negative') direction = theme.consensusShift >= 0 ? 'down' : 'up'
    return { ticker: h.ticker, direction }
  })
}

export default function ThemeField({ graph, metrics, signalsInRange, timeCursor, portfolioFocusOn }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // Themes with an edge (direct or 1-hop) to a portfolio holding — reuses the
  // exact getPortfolioSubgraph pattern already established for Orbit's
  // portfolio-focus dimming (2-hop BFS from every held instrument).
  const portfolioThemeIds = useMemo(() => {
    const sub = getPortfolioSubgraph(graph)
    const ids = new Set<string>()
    for (const id of sub) {
      const e = graph.nodes.get(id)
      if (e?.type === 'theme') ids.add(id)
    }
    return ids
  }, [graph])

  const signalThemeIds = useMemo(() => {
    const ids = new Set<string>()
    for (const s of signalsInRange) {
      for (const step of s.chain) if (step.type === 'theme') ids.add(step.node)
    }
    return ids
  }, [signalsInRange])

  const rankedThemes = useMemo(() => {
    const candidates = allThemes.filter(t =>
      portfolioFocusOn
        ? portfolioThemeIds.has(t.id)
        : portfolioThemeIds.has(t.id) || signalThemeIds.has(t.id),
    )
    return [...candidates].sort((a, b) => themeIntensity(b) - themeIntensity(a))
  }, [portfolioThemeIds, signalThemeIds, portfolioFocusOn])

  if (rankedThemes.length === 0) {
    return <div className="theme-field-empty">No themes active for this range yet.</div>
  }

  return (
    <div className="theme-field-grid">
      {rankedThemes.map(theme => {
        const fullHistory = themeConsensusHistory[theme.id] ?? []
        const clippedHistory = timeCursor
          ? fullHistory.filter(p => p.fy < timeCursor.fy || (p.fy === timeCursor.fy && p.fq <= timeCursor.fq))
          : fullHistory
        const historyForMomentum = clippedHistory.length >= 1 ? clippedHistory : fullHistory
        const momentum = classifyMomentum(historyForMomentum, theme.status)
        const momentumMeta = MOMENTUM_META[momentum]
        const chorusLen = buildChorus(theme.id, graph).length
        const isExpanded = expandedId === theme.id
        const impactChips = findPortfolioImpact(theme, graph)

        return (
          <div
            key={theme.id}
            className={`theme-card${isExpanded ? ' theme-card-expanded' : ''}`}
            style={isExpanded ? { gridColumn: '1 / -1' } : undefined}
          >
            <button
              type="button"
              className="theme-card-head"
              onClick={() => setExpandedId(isExpanded ? null : theme.id)}
              aria-expanded={isExpanded}
            >
              <div className="theme-card-top">
                <span className="theme-card-label">{theme.label}</span>
                <span className={`theme-momentum-badge momentum-${momentum}`} style={{ color: momentumMeta.color, borderColor: momentumMeta.color + '55', background: momentumMeta.color + '14' }}>
                  {momentumMeta.arrow} {momentumMeta.label}
                </span>
              </div>
              <div className="theme-card-meta-row">
                <span className="theme-card-voices">{chorusLen} voice{chorusLen === 1 ? '' : 's'}</span>
                {clippedHistory.length >= 2 && (
                  <Sparkline
                    values={clippedHistory.map(p => p.value)}
                    width={64}
                    height={18}
                    color={momentumMeta.color}
                  />
                )}
              </div>
            </button>

            {impactChips.length > 0 && (
              <div className="theme-card-footer">
                {impactChips.map(chip => (
                  <span key={chip.ticker} className={`theme-impact-chip ${chip.direction}`}>
                    {chip.ticker} {chip.direction === 'up' ? '↑' : chip.direction === 'down' ? '↓' : '→'}
                  </span>
                ))}
              </div>
            )}

            {isExpanded && (
              <div className="theme-card-drilldown">
                <EvidenceDrilldown entityId={theme.id} graph={graph} metrics={metrics} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
