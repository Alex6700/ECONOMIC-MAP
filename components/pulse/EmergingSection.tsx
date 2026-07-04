'use client'

// ─── Pulse emerging themes (front-page rebuild) ───────────────────────────────
//
// Themes with status 'forming' (being born) get their own slot, distinct from
// the "moved" rail — a forming theme with few voices wouldn't rank highly by
// intensity/evidence-delta alone, but "this is new" is itself the story.
// 'fading' themes get a lighter secondary callout for symmetry (dying, not
// just being born). Each row shows its underlying holdings so it isn't just
// a bare label.

import { useMemo } from 'react'
import type { EngineGraph, Instrument } from '@/lib/engine/types'
import { getNeighbors } from '@/lib/engine/graph'
import { buildChorus } from '@/lib/engine/chorus'
import { themes as allThemes } from '@/lib/data/seed'

interface Props {
  graph: EngineGraph
}

function monthDay(iso: string): string {
  const [, m, d] = iso.split('-')
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${months[Number(m) - 1]} ${Number(d)}`
}

export default function EmergingSection({ graph }: Props) {
  const forming = useMemo(() => allThemes.filter(t => t.status === 'emerging'), [])
  const fading = useMemo(() => allThemes.filter(t => t.status === 'fading'), [])

  if (forming.length === 0 && fading.length === 0) {
    return (
      <div className="emerging-section">
        <div className="pulse-section-title">Emerging</div>
        <div className="emerging-empty">No themes forming or fading this period.</div>
      </div>
    )
  }

  return (
    <div className="emerging-section">
      <div className="pulse-section-title">Emerging</div>
      {forming.map(theme => {
        const holdings = getNeighbors(graph, theme.id)
          .filter((n): n is typeof n & { entity: Instrument } => n.entity.type === 'holding')
          .map(n => n.entity.ticker)
        const voiceCount = buildChorus(theme.id, graph).length
        return (
          <div key={theme.id} className="emerging-row emerging-forming">
            <div className="emerging-row-label">{theme.label}</div>
            <div className="emerging-row-meta">
              forming · first heard {monthDay(theme.formedOn)} · {voiceCount} voice{voiceCount === 1 ? '' : 's'}
              {voiceCount > 0 ? ' and climbing' : ''}
            </div>
            {holdings.length > 0 && (
              <div className="emerging-row-holdings">
                {holdings.map(t => <span key={t} className="emerging-holding-chip">{t}</span>)}
              </div>
            )}
          </div>
        )
      })}
      {fading.map(theme => (
        <div key={theme.id} className="emerging-row emerging-fading">
          <div className="emerging-row-label">{theme.label}</div>
          <div className="emerging-row-meta">fading · falling out of the narrative</div>
        </div>
      ))}
    </div>
  )
}
