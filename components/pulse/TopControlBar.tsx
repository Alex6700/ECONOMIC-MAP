'use client'

// ─── Pulse top control bar (V2_SPEC.md §2.2) ──────────────────────────────────
//
// Replaces DayNav. Preset buttons drive `timeRangePreset`; Quarter/6M additionally
// reveal a scrubber bound to `timeCursor`. The play button animates `timeCursor`
// through the available quarters over ~4s, skipping straight to the end when
// `prefers-reduced-motion` is set. The portfolio toggle is the existing
// `portfolioFocusOn` store flag, relabeled "Through my portfolio".

import { useEffect, useRef, useState } from 'react'
import { useMapStore, type TimeRangePreset } from '@/lib/store'
import { themeConsensusHistory } from '@/lib/data/history'

const PRESETS: Array<{ key: TimeRangePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'quarter', label: 'Quarter' },
  { key: '6m', label: '6M' },
]

// Every themeConsensusHistory series shares the same 6-quarter spine
// (FY2025 Q1 → FY2026 Q2); C_AI's series is used purely as the canonical
// quarter axis for the scrubber/play control, not for its values.
const QUARTERS = (themeConsensusHistory.C_AI ?? []).map(p => ({ fy: p.fy, fq: p.fq }))

function quarterLabel(q: { fy: number; fq: number }): string {
  return `Q${q.fq} '${String(q.fy).slice(2)}`
}

function sameQuarter(a: { fy: number; fq: number } | null, b: { fy: number; fq: number }): boolean {
  return !!a && a.fy === b.fy && a.fq === b.fq
}

const PLAY_DURATION_MS = 4000

export default function TopControlBar() {
  const {
    timeRangePreset, setTimeRangePreset,
    timeCursor, setTimeCursor,
    portfolioFocusOn, togglePortfolioFocus,
  } = useMapStore()

  const [playing, setPlaying] = useState(false)
  const playTimerRef = useRef<number | null>(null)

  const scrubberEnabled = timeRangePreset === 'quarter' || timeRangePreset === '6m'
  const cursorIdx = timeCursor
    ? QUARTERS.findIndex(q => sameQuarter(q, timeCursor))
    : QUARTERS.length - 1

  const stopPlaying = () => {
    setPlaying(false)
    if (playTimerRef.current !== null) {
      window.clearInterval(playTimerRef.current)
      playTimerRef.current = null
    }
  }

  useEffect(() => stopPlaying, [])

  const handlePresetClick = (preset: TimeRangePreset) => {
    setTimeRangePreset(preset)
    if (preset !== 'quarter' && preset !== '6m') {
      stopPlaying()
      setTimeCursor(null)
    }
  }

  const handlePlay = () => {
    if (playing) { stopPlaying(); return }
    if (QUARTERS.length === 0) return

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (reduceMotion) {
      setTimeCursor(QUARTERS[QUARTERS.length - 1])
      return
    }

    setPlaying(true)
    let i = timeCursor ? Math.max(0, QUARTERS.findIndex(q => sameQuarter(q, timeCursor))) : 0
    setTimeCursor(QUARTERS[i])
    const stepMs = PLAY_DURATION_MS / QUARTERS.length
    playTimerRef.current = window.setInterval(() => {
      i += 1
      if (i >= QUARTERS.length) {
        stopPlaying()
        return
      }
      setTimeCursor(QUARTERS[i])
    }, stepMs)
  }

  return (
    <div className="pulse-control-bar">
      <div className="pulse-preset-row">
        <div className="pulse-preset-group">
          {PRESETS.map(p => (
            <button
              key={p.key}
              type="button"
              className={`pulse-preset-btn${timeRangePreset === p.key ? ' active' : ''}`}
              onClick={() => handlePresetClick(p.key)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`pulse-play-btn${playing ? ' playing' : ''}`}
          onClick={handlePlay}
          disabled={!scrubberEnabled}
          title={scrubberEnabled ? (playing ? 'Pause' : 'Play through quarters') : 'Switch to Quarter or 6M to scrub time'}
        >
          {playing ? '❚❚' : '▶'}
        </button>

        <button
          type="button"
          className={`pulse-portfolio-toggle${portfolioFocusOn ? ' active' : ''}`}
          onClick={togglePortfolioFocus}
        >
          <span className="pulse-portfolio-toggle-dot" />
          Through my portfolio
        </button>
      </div>

      {scrubberEnabled && QUARTERS.length > 1 && (
        <div className="pulse-scrubber-row">
          <input
            type="range"
            className="pulse-scrubber"
            min={0}
            max={QUARTERS.length - 1}
            step={1}
            value={Math.max(0, cursorIdx)}
            onChange={e => setTimeCursor(QUARTERS[Number(e.target.value)])}
            aria-label="Scrub through quarters"
          />
          <div className="pulse-scrubber-labels">
            {QUARTERS.map((q, i) => (
              <span key={i} className={i === cursorIdx ? 'active' : ''}>{quarterLabel(q)}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
