'use client'

// ─── Beliefs (V2_SPEC.md §3) ───────────────────────────────────────────────────
//
// Replaces Theses' content on the same /theses route (§0 routing notes — only
// the AppNav label changes to "Beliefs"). Onboarding banner (§3.1, first-load
// only) above a 2-column grid of rebuilt thesis cards (§3.2). No side drawer
// anywhere — EntityDrawer is intentionally not imported; every drill-down is
// the shared inline EvidenceDrilldown, same mechanic as Pulse.

import { useMemo, useRef } from 'react'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import ThesisBoard from '@/components/theses/ThesisBoard'
import BeliefsOnboarding from '@/components/theses/BeliefsOnboarding'
import { useMapStore } from '@/lib/store'
import { buildGraph } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { theses, thesisValidationSignals, holdings } from '@/lib/data/seed'

export default function BeliefsPage() {
  const { beliefsOnboardingSeen, setBeliefsOnboardingSeen } = useMapStore()

  const graph = useMemo(() => buildGraph(), [])
  const metrics = useMemo(() => computeMetrics(graph, thesisValidationSignals), [graph])

  // "Portfolio exists" — same signal EconomicMap/ThemeField use for portfolio
  // focus: at least one holding flagged inPortfolio.
  const portfolioExists = useMemo(() => holdings.some(h => h.inPortfolio), [])
  const showOnboarding = portfolioExists && !beliefsOnboardingSeen

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const registerCardRef = (id: string, el: HTMLDivElement | null) => {
    if (el) cardRefs.current.set(id, el)
    else cardRefs.current.delete(id)
  }
  const scrollToThesis = (id: string) => {
    cardRefs.current.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="theses-body">
        {showOnboarding && (
          <BeliefsOnboarding
            theses={theses}
            metrics={metrics}
            onEdit={scrollToThesis}
            onClose={() => setBeliefsOnboardingSeen(true)}
          />
        )}
        <ThesisBoard
          theses={theses}
          graph={graph}
          metrics={metrics}
          onCardRef={registerCardRef}
        />
      </div>
    </div>
  )
}
