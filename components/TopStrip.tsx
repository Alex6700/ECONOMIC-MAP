'use client'

import { marketData } from '@/lib/data/seed'

interface Ticker {
  label: string
  value: number
  change: number
  prefix?: string
  suffix?: string
  decimals?: number
}

const tickers: Ticker[] = [
  { label: 'S&P 500',   ...marketData.sp500,   prefix: '',  suffix: '',   decimals: 2 },
  { label: 'Russell',   ...marketData.russell,  prefix: '',  suffix: '',   decimals: 2 },
  { label: 'VIX',       ...marketData.vix,      prefix: '',  suffix: '',   decimals: 2 },
  { label: 'Gold',      ...marketData.gold,     prefix: '$', suffix: '',   decimals: 2 },
  { label: 'Brent',     ...marketData.oil,      prefix: '$', suffix: '',   decimals: 2 },
  { label: 'UST 10Y',   ...marketData.ust10y,   prefix: '',  suffix: '%',  decimals: 2 },
  { label: 'DXY',       ...marketData.dxy,      prefix: '',  suffix: '',   decimals: 2 },
]

export default function TopStrip() {
  return (
    <div className="top-strip">
      <div className="strip-logo">
        <span className="logo-mark">◈</span>
        <span className="logo-text">ECONOMIC MAP</span>
      </div>
      <div className="strip-divider" />
      <div className="tickers">
        {tickers.map((t) => {
          const up = t.change >= 0
          const sign = up ? '+' : ''
          return (
            <div key={t.label} className="ticker-item">
              <span className="ticker-label">{t.label}</span>
              <span className="ticker-value">
                {t.prefix}{t.value.toFixed(t.decimals ?? 2)}{t.suffix}
              </span>
              <span className={`ticker-change ${up ? 'up' : 'down'}`}>
                {sign}{t.change.toFixed(2)}{t.suffix ? t.suffix : '%'}
              </span>
            </div>
          )
        })}
      </div>
      <div className="strip-right">
        <span className="strip-date">30 Jun 2026</span>
        <span className="strip-simulated">SIMULATED DATA</span>
      </div>
    </div>
  )
}
