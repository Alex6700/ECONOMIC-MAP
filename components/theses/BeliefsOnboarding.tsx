'use client'

// ─── Beliefs onboarding banner (V2_SPEC.md §3.1) ──────────────────────────────
//
// Shown once per session, above the thesis board, only when a portfolio
// exists. Surfaces the 2-3 theses whose `themeIds` carry the most aggregate
// `portfolioWeight` (existing metrics.ts metric, summed per theme across each
// thesis's themeIds) — "here's the worldview you're implicitly betting on."
// Keep/Edit/Dismiss all just close the banner (no backend persistence layer
// exists — this is a UI moment, not a write); Edit additionally scrolls to
// that thesis card via the ref map the page hands down.

import { useMemo } from 'react'
import type { Thesis } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'

interface Props {
  theses: Thesis[]
  metrics: GraphMetrics
  onEdit: (thesisId: string) => void
  onClose: () => void
}

export default function BeliefsOnboarding({ theses, metrics, onEdit, onClose }: Props) {
  const topBets = useMemo(() => {
    return theses
      .map(thesis => ({
        thesis,
        weight: thesis.themeIds.reduce((sum, id) => sum + (metrics.portfolioWeight.get(id) ?? 0), 0),
      }))
      .filter(b => b.weight > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
  }, [theses, metrics])

  if (topBets.length === 0) return null

  return (
    <div className="beliefs-onboarding">
      <div className="beliefs-onboarding-text">
        Based on your portfolio, here&rsquo;s the worldview you&rsquo;re implicitly betting on:
      </div>
      <div className="beliefs-onboarding-chips">
        {topBets.map(({ thesis }) => (
          <div key={thesis.id} className="beliefs-onboarding-chip">
            <span className="beliefs-onboarding-chip-title">{thesis.title}</span>
            <div className="beliefs-onboarding-chip-actions">
              <button type="button" className="primary" onClick={onClose}>Keep</button>
              <button type="button" onClick={() => { onEdit(thesis.id); onClose() }}>Edit</button>
              <button type="button" onClick={onClose}>Dismiss</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
