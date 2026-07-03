// ─── Market tape history (Pulse front-page rebuild) ───────────────────────────
//
// Biweekly points, 2026-01-05 -> 2026-06-30 (14 points ~ 6 months), so the
// Today/Week/Month/Quarter/6M presets each clip to a meaningfully different
// window. Final point matches lib/data/seed.ts's `marketData` current values
// exactly, so the tape's "now" reading and TopStrip's ticker never disagree.
// Simulated, like the rest of the dataset.

export interface MarketPoint {
  date: string   // ISO yyyy-mm-dd
  value: number
}

export interface MarketEvent {
  date: string
  label: string   // shown as a tooltip on the annotated point
}

export interface MarketSeries {
  label: string
  points: MarketPoint[]
  events: MarketEvent[]
  suffix?: string
  decimals: number
}

const DATES = [
  '2026-01-05', '2026-01-19', '2026-02-02', '2026-02-16',
  '2026-03-02', '2026-03-16', '2026-03-30', '2026-04-13',
  '2026-04-27', '2026-05-11', '2026-05-25', '2026-06-08',
  '2026-06-22', '2026-06-30',
]

function series(values: number[]): MarketPoint[] {
  return DATES.map((date, i) => ({ date, value: values[i] }))
}

export const marketHistory: Record<'sp500' | 'vix' | 'ust10y', MarketSeries> = {
  sp500: {
    label: 'S&P 500',
    decimals: 0,
    points: series([5612, 5648, 5701, 5665, 5730, 5789, 5744, 5802, 5768, 5825, 5791, 5834, 5809, 5847.23]),
    events: [],
  },
  ust10y: {
    label: 'UST 10Y',
    suffix: '%',
    decimals: 2,
    // Rising trend all period — the physical expression of the Higher-for-Longer
    // Rates theme (consensusShift -5, i.e. losing ground to a hawkish repricing).
    // Final-day jump matches the Powell signal dated 2026-06-30 in seed.ts.
    points: series([3.92, 3.98, 4.02, 4.08, 4.05, 4.11, 4.15, 4.12, 4.18, 4.22, 4.26, 4.31, 4.35, 4.42]),
    events: [{ date: '2026-06-30', label: "Powell: rate path steepens — Higher-for-Longer Rates" }],
  },
  vix: {
    label: 'VIX',
    decimals: 1,
    points: series([15.2, 14.6, 16.8, 18.4, 15.9, 14.1, 17.2, 15.5, 19.8, 16.3, 14.9, 15.7, 18.1, 16.82]),
    events: [],
  },
}

// Clip a series to [start, end] inclusive (ISO date strings) — mirrors
// lib/engine/ranking.ts's filterSignalsByDateRange semantics so the tape and
// the delta rail always agree on what "this window" means. Always keeps at
// least the last 2 points so a narrow window (Today) still draws a sparkline
// instead of going empty.
export function clipMarketSeries(pts: MarketPoint[], start: string, end: string): MarketPoint[] {
  const inRange = pts.filter(p => p.date >= start && p.date <= end)
  if (inRange.length >= 2) return inRange
  return pts.slice(-2)
}
