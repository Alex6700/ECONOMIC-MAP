'use client'

// ─── The Wire — what management said (front-page rebuild) ────────────────────
//
// The missing event layer: Pulse's cards jump straight to derived themes
// without ever showing the earnings-call statements they were built from.
// The Wire is the primary-source feed underneath everything else — a plain
// chronological list of voice quotes in the current window, each tagged with
// the theme it feeds. Every claim on this page is two taps from here.

import { useMemo } from 'react'
import Link from 'next/link'
import type { DateRange } from '@/lib/engine/ranking'
import type { EngineGraph, Theme } from '@/lib/engine/types'
import { voices } from '@/lib/data/seed'

interface Props {
  graph: EngineGraph
  dateRange: DateRange
}

const WIRE_LIMIT = 6

function firstConnectedTheme(voiceId: string, graph: EngineGraph): Theme | null {
  for (const e of graph.edgesBySource.get(voiceId) ?? []) {
    const entity = graph.nodes.get(e.target)
    if (entity?.type === 'theme') return entity
  }
  return null
}

export default function TheWire({ graph, dateRange }: Props) {
  const items = useMemo(() => {
    const inRange = voices.filter(v => v.ts >= dateRange.start && v.ts <= dateRange.end)
    // Fall back to the most recent voices overall if the window is narrow
    // enough that nothing lands in it (e.g. "Today" with no calls that day) —
    // the Wire should never go silent when there's real data to show.
    const pool = inRange.length > 0 ? inRange : voices
    return [...pool]
      .sort((a, b) => b.ts.localeCompare(a.ts))
      .slice(0, WIRE_LIMIT)
      .map(v => ({ voice: v, theme: firstConnectedTheme(v.id, graph) }))
  }, [graph, dateRange])

  return (
    <div className="the-wire">
      <div className="pulse-section-title">The wire — what management said</div>
      {items.map(({ voice, theme }) => (
        <div key={voice.id} className="wire-row">
          <span
            className="wire-avatar"
            style={{ background: voice.avatarColor + '33', color: voice.avatarColor }}
          >
            {voice.avatarInitials}
          </span>
          <div className="wire-body">
            <span className="wire-source">{voice.company} · {voice.speaker}:</span>{' '}
            <span className="wire-quote">&ldquo;{voice.quote}&rdquo;</span>{' '}
            {theme && (
              <Link href={`/threads/${theme.id}`} className="wire-theme-link">
                → {theme.label}
              </Link>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
