'use client'

import { useMemo, useState } from 'react'
import type { EngineGraph, Instrument } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { classifyMomentum } from '@/lib/engine/distance'
import { themeConsensusHistory } from '@/lib/data/history'
import { themes as allThemes } from '@/lib/data/seed'
import EvidenceStrip from '@/components/shared/EvidenceStrip'

interface Props {
  graph: EngineGraph
  metrics: GraphMetrics
}

// Hand-mapped country -> theme hint (seed has ~8 countries with real themes)
const COUNTRY_THEME_HINTS: Record<string, string> = {
  Taiwan:  'T_TAIWAN',
  China:   'T_CHINACONSUMER',
  US:      'T_RATES',
  Global:  'T_AIPOWER',
  France:  'T_LUXURYCHINA',
  Canada:  'T_NUCLEAR',
  Denmark: '',
}

const MOMENTUM_ARROW: Record<string, string> = {
  heating: '▲', cooling: '▼', stable: '—', emerging: '◆',
}
const MOMENTUM_COLOR: Record<string, string> = {
  heating: '#34d399', cooling: '#60a5fa', stable: 'var(--text-muted)', emerging: '#a78bfa',
}

const BAR_W = 560
const ROW_H = 44
const ROW_GAP = 8

export default function GeographyView({ graph, metrics }: Props) {
  const [selectedThemeId, setSelectedThemeId] = useState<string | null>(null)

  const holdings = useMemo(
    () => [...graph.nodes.values()].filter((e): e is Instrument => e.type === 'holding'),
    [graph],
  )

  // Each country's total = sum of marketCap of every holding that lists it in geoExposure
  // A holding contributes its full marketCap to each listed country (real exposure, not split).
  // Normalize by sum-over-all-entries so percentages sum to ~N×100% conceptually,
  // then scale relative to the largest bucket for bar width. Document: this overstates
  // single-country totals on purpose — it measures gross exposure breadth, not weight.
  const countryData = useMemo(() => {
    const totals = new Map<string, number>()
    for (const h of holdings) {
      const cap = h.marketCap ?? 10
      for (const country of (h.geoExposure ?? [h.geography])) {
        totals.set(country, (totals.get(country) ?? 0) + cap)
      }
    }
    const grandTotal = [...totals.values()].reduce((s, v) => s + v, 0) || 1
    const rows = [...totals.entries()]
      .map(([country, total]) => {
        const pct = Math.round((total / grandTotal) * 100)
        const themeId = COUNTRY_THEME_HINTS[country] ?? ''
        const theme = allThemes.find(t => t.id === themeId)
        const hist = themeId ? (themeConsensusHistory[themeId] ?? []) : []
        const momentum = theme ? classifyMomentum(hist, theme.status) : null
        // "moving against" = consensusShift < 0 on a geopolitical theme
        const movingAgainst = theme && theme.consensusShift < 0
        return { country, pct, total, themeId, theme, momentum, movingAgainst }
      })
      .sort((a, b) => b.total - a.total || a.country.localeCompare(b.country))
    return rows
  }, [holdings])

  const maxPct = Math.max(...countryData.map(r => r.pct), 1)

  const adverseCount = countryData.filter(r => r.movingAgainst).reduce((s, r) => s + r.pct, 0)

  const svgH = countryData.length * (ROW_H + ROW_GAP) + 24

  return (
    <div className="terrain-view">
      <div className="terrain-canvas-wrap">
        <svg width={800} height={svgH} viewBox={`0 0 800 ${svgH}`} className="terrain-svg">
          {countryData.map((row, i) => {
            const y = i * (ROW_H + ROW_GAP)
            const barLen = Math.max((row.pct / maxPct) * BAR_W, 4)
            const isSelected = selectedThemeId === row.themeId && row.themeId !== ''
            const clickable = !!row.themeId

            return (
              <g
                key={row.country}
                className={`terrain-geo-row${clickable ? ' clickable' : ''}`}
                onClick={clickable ? () => setSelectedThemeId(prev => prev === row.themeId ? null : row.themeId) : undefined}
                style={{ cursor: clickable ? 'pointer' : 'default' }}
              >
                {/* Country label */}
                <text x={0} y={y + 16} fontSize={12} fill="var(--text-primary)" fontWeight={500}>
                  {row.country}
                </text>
                {/* Bar */}
                <rect
                  x={110} y={y + 4}
                  width={barLen} height={24}
                  rx={3}
                  fill={isSelected ? 'rgba(96,165,250,0.2)' : 'var(--bg-panel)'}
                  stroke={isSelected ? 'var(--accent-blue)' : 'var(--border-subtle)'}
                  strokeWidth={isSelected ? 1.5 : 1}
                />
                {/* Pct label */}
                <text x={116 + barLen} y={y + 20} fontSize={11} fill="var(--text-muted)">
                  {row.pct}%
                </text>
                {/* Theme badge */}
                {row.theme && row.momentum ? (
                  <g>
                    <rect
                      x={620} y={y + 6} width={160} height={20} rx={10}
                      fill="var(--bg-elevated)"
                      stroke={MOMENTUM_COLOR[row.momentum]}
                      strokeWidth={1}
                    />
                    <text x={628} y={y + 19} fontSize={10} fill={MOMENTUM_COLOR[row.momentum]}>
                      {MOMENTUM_ARROW[row.momentum]} {row.theme.label.slice(0, 18)}{row.theme.label.length > 18 ? '…' : ''}
                    </text>
                  </g>
                ) : (
                  <g>
                    <rect x={620} y={y + 6} width={140} height={20} rx={10} fill="var(--bg-elevated)" stroke="var(--border-subtle)" strokeWidth={1} />
                    <text x={628} y={y + 19} fontSize={10} fill="var(--text-muted)">no linked theme</text>
                  </g>
                )}
              </g>
            )
          })}
        </svg>
      </div>

      {adverseCount > 0 && (
        <div className="terrain-geo-footer">
          {adverseCount}% of your book sits in countries with an active geopolitical theme moving against them this quarter
        </div>
      )}

      {selectedThemeId && (
        <EvidenceStrip
          entityId={selectedThemeId}
          graph={graph}
          metrics={metrics}
          onClose={() => setSelectedThemeId(null)}
        />
      )}
    </div>
  )
}
