'use client'

// ─── Pulse (V2_SPEC.md §2) ─────────────────────────────────────────────────────
//
// Replaces Briefing's content on the same /briefing route (§0 routing notes —
// only the AppNav label changes to "Pulse"). Top control bar → theme field
// (main column) → ranked delta rail (right column). No side drawer anywhere:
// every drill-down is the shared inline EvidenceDrilldown.

import { useMemo } from 'react'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import TopControlBar from '@/components/pulse/TopControlBar'
import ThemeField from '@/components/pulse/ThemeField'
import DeltaRail from '@/components/pulse/DeltaRail'
import { useMapStore } from '@/lib/store'
import { buildGraph } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { thesisValidationSignals } from '@/lib/data/seed'
import { getSignalDates, resolveDateRange, filterSignalsByDateRange, rankSignals } from '@/lib/engine/ranking'

export default function PulsePage() {
  const { timeRangePreset, timeCursor, portfolioFocusOn } = useMapStore()

  const graph = useMemo(() => buildGraph(), [])
  const metrics = useMemo(() => computeMetrics(graph, thesisValidationSignals), [graph])
  const dates = useMemo(() => getSignalDates(thesisValidationSignals), [])

  // resolveDateRange clamps gracefully: with only a 3-day signal spread in the
  // seed, Week/Month/Quarter/6M all collapse to "every available signal"
  // rather than overclaiming a range the data can't back up (§2.2).
  const dateRange = useMemo(() => resolveDateRange(timeRangePreset, dates), [timeRangePreset, dates])

  const signalsInRange = useMemo(
    () => filterSignalsByDateRange(thesisValidationSignals, dateRange),
    [dateRange],
  )

  const rankedSignals = useMemo(
    () => rankSignals(signalsInRange, graph, metrics),
    [signalsInRange, graph, metrics],
  )

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="briefing-body">
        <TopControlBar />
        <div className="briefing-layout">
          <div className="briefing-feed-col">
            <div className="briefing-feed-inner">
              <ThemeField
                graph={graph}
                metrics={metrics}
                signalsInRange={signalsInRange}
                timeCursor={timeCursor}
                portfolioFocusOn={portfolioFocusOn}
              />
            </div>
          </div>
          <div className="impact-summary-rail">
            <DeltaRail rankedSignals={rankedSignals} graph={graph} metrics={metrics} />
          </div>
        </div>
      </div>
    </div>
  )
}
