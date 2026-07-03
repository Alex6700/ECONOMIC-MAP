'use client'

// ─── Pulse market tape (front-page rebuild) ───────────────────────────────────
//
// Three index cards (S&P 500, UST 10Y, VIX) with a sparkline clipped to the
// current date-range preset. Clicking a card expands a full inline chart with
// axis labels and event markers directly below the row — never a side panel,
// consistent with every other drilldown in Pulse.

import { useState } from 'react'
import type { DateRange } from '@/lib/engine/ranking'
import { marketHistory, clipMarketSeries, type MarketSeries } from '@/lib/data/marketHistory'
import Sparkline from '@/components/shared/Sparkline'

interface Props {
  dateRange: DateRange
}

type TickerKey = keyof typeof marketHistory

function formatValue(v: number, series: MarketSeries): string {
  return v.toFixed(series.decimals) + (series.suffix ?? '')
}

function monthDay(iso: string): string {
  const [, m, d] = iso.split('-')
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${months[Number(m) - 1]} ${Number(d)}`
}

function FullChart({ series, points }: { series: MarketSeries; points: { date: string; value: number }[] }) {
  const values = points.map(p => p.value)
  const minV = Math.min(...values)
  const maxV = Math.max(...values)
  const range = maxV - minV || 1
  const W = 640, H = 140, PAD = 8

  const coords = points.map((p, i) => {
    const x = PAD + (i / Math.max(points.length - 1, 1)) * (W - PAD * 2)
    const y = PAD + (H - PAD * 2) - ((p.value - minV) / range) * (H - PAD * 2)
    return { x, y, ...p }
  })
  const path = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ')

  return (
    <div className="market-tape-fullchart">
      <div className="market-tape-fullchart-header">
        <span className="market-tape-fullchart-title">{series.label}</span>
        <span className="market-tape-fullchart-range">
          {formatValue(minV, series)} – {formatValue(maxV, series)}
        </span>
      </div>
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="market-tape-fullchart-svg">
        <path d={path} fill="none" stroke="#60a5fa" strokeWidth={1.75} />
        {coords.map((c, i) => {
          const evt = series.events.find(e => e.date === c.date)
          if (!evt) return null
          return (
            <g key={i}>
              <circle cx={c.x} cy={c.y} r={3.5} fill="#f97316" stroke="#050512" strokeWidth={1} />
              <title>{evt.label}</title>
            </g>
          )
        })}
      </svg>
      <div className="market-tape-fullchart-axis">
        <span>{monthDay(points[0].date)}</span>
        <span>{monthDay(points[points.length - 1].date)}</span>
      </div>
      {series.events.length > 0 && (
        <div className="market-tape-events">
          {series.events.map(e => (
            <div key={e.date} className="market-tape-event-row">
              <span className="market-tape-event-dot" />
              <span className="market-tape-event-date">{monthDay(e.date)}</span>
              <span>{e.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function MarketTape({ dateRange }: Props) {
  const [expanded, setExpanded] = useState<TickerKey | null>(null)

  const tickers = Object.keys(marketHistory) as TickerKey[]

  return (
    <div className="market-tape">
      <div className="market-tape-row">
        {tickers.map(key => {
          const series = marketHistory[key]
          const clipped = clipMarketSeries(series.points, dateRange.start, dateRange.end)
          const first = clipped[0].value
          const last = clipped[clipped.length - 1].value
          const delta = last - first
          const up = delta >= 0
          const isExpanded = expanded === key

          return (
            <button
              key={key}
              type="button"
              className={`market-tape-card${isExpanded ? ' expanded' : ''}`}
              onClick={() => setExpanded(isExpanded ? null : key)}
              aria-expanded={isExpanded}
            >
              <div className="market-tape-card-left">
                <div className="market-tape-card-label">{series.label}</div>
                <div className="market-tape-card-value">
                  {formatValue(last, series)}
                  <span className={`market-tape-card-delta ${up ? 'up' : 'down'}`}>
                    {up ? '+' : ''}{formatValue(delta, series)}
                  </span>
                </div>
              </div>
              <Sparkline
                values={clipped.map(p => p.value)}
                width={64}
                height={22}
                color={up ? '#34d399' : '#f87171'}
              />
            </button>
          )
        })}
      </div>

      {expanded && (
        <FullChart
          series={marketHistory[expanded]}
          points={clipMarketSeries(marketHistory[expanded].points, dateRange.start, dateRange.end)}
        />
      )}
    </div>
  )
}
