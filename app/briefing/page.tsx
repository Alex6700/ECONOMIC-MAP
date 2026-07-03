'use client'

// ─── Pulse (V2_SPEC.md §2, front-page rebuild) ────────────────────────────────
//
// Replaces the flat 22-card theme grid with an actual reading order: market
// tape (narrated, not decorative) -> the lead story -> a short ranked "also
// moved" list -> emerging/wire two-column -> a footer that's honest about how
// many themes didn't move today, with the full theme grid demoted to an
// on-demand "view all" expansion. No side drawer anywhere — every drill-down
// is the shared inline EvidenceDrilldown.

import { useMemo, useState } from 'react'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import TopControlBar from '@/components/pulse/TopControlBar'
import MarketTape from '@/components/pulse/MarketTape'
import StoryCard from '@/components/pulse/StoryCard'
import AlsoMoved from '@/components/pulse/AlsoMoved'
import EmergingSection from '@/components/pulse/EmergingSection'
import TheWire from '@/components/pulse/TheWire'
import ThemeField from '@/components/pulse/ThemeField'
import { useMapStore } from '@/lib/store'
import { buildGraph } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { thesisValidationSignals, themes as allThemes } from '@/lib/data/seed'
import { themeConsensusHistory } from '@/lib/data/history'
import { classifyMomentum } from '@/lib/engine/distance'
import { getSignalDates, resolveDateRange, filterSignalsByDateRange, rankSignals, classifyStoryType } from '@/lib/engine/ranking'

export default function PulsePage() {
  const { timeRangePreset, timeCursor, portfolioFocusOn } = useMapStore()
  // Collapsed by default: the compact header (headline, one real sentence,
  // chorus avatars + impact chips) is the whole point of the redesign — the
  // chart/full chorus/type signature are a click away, not the first thing
  // you see.
  const [leadExpanded, setLeadExpanded] = useState(false)
  const [viewAllThemes, setViewAllThemes] = useState(false)

  const graph = useMemo(() => buildGraph(), [])
  const metrics = useMemo(() => computeMetrics(graph, thesisValidationSignals), [graph])
  const dates = useMemo(() => getSignalDates(thesisValidationSignals), [])

  // resolveDateRange clamps gracefully: with only a 3-day signal spread in the
  // seed, Week/Month/Quarter/6M all collapse to "every available signal"
  // rather than overclaiming a range the data can't back up (§2.2). The
  // market tape and the Wire both key off this same range so the whole page
  // agrees on what "this window" means.
  const dateRange = useMemo(() => resolveDateRange(timeRangePreset, dates), [timeRangePreset, dates])

  const signalsInRange = useMemo(
    () => filterSignalsByDateRange(thesisValidationSignals, dateRange),
    [dateRange],
  )

  const rankedSignals = useMemo(
    () => rankSignals(signalsInRange, graph, metrics),
    [signalsInRange, graph, metrics],
  )

  const lead = rankedSignals[0] ?? null
  const rest = rankedSignals.slice(1)

  // "Unchanged" = themes with momentum 'stable' this period — everything the
  // Lead/Also-moved/Emerging sections didn't already surface as heating,
  // cooling, or forming/fading. Honest inventory, not hidden: one line + an
  // on-demand expansion, never the default view.
  const unchangedCount = useMemo(() => {
    return allThemes.filter(t => {
      const history = themeConsensusHistory[t.id] ?? []
      return classifyMomentum(history, t.status) === 'stable'
    }).length
  }, [])

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="briefing-body">
        <TopControlBar />
        <div className="pulse-frontpage">
          <MarketTape dateRange={dateRange} />

          {lead ? (
            <StoryCard
              ranked={lead}
              storyType={classifyStoryType(lead.signal, lead.score, graph)}
              graph={graph}
              metrics={metrics}
              variant="lead"
              isExpanded={leadExpanded}
              onToggle={() => setLeadExpanded(v => !v)}
              portfolioFocusOn={portfolioFocusOn}
            />
          ) : (
            <div className="pulse-lead-empty">No signals for this range yet.</div>
          )}

          <AlsoMoved rankedSignals={rest} graph={graph} metrics={metrics} />

          <div className="pulse-two-col">
            <EmergingSection graph={graph} />
            <TheWire graph={graph} dateRange={dateRange} />
          </div>

          <div className="pulse-footer">
            <span>{unchangedCount} theme{unchangedCount === 1 ? '' : 's'} unchanged today</span>
            <button type="button" className="pulse-footer-viewall" onClick={() => setViewAllThemes(v => !v)}>
              {viewAllThemes ? 'Hide all themes' : 'View all themes'}
            </button>
          </div>

          {viewAllThemes && (
            <ThemeField
              graph={graph}
              metrics={metrics}
              signalsInRange={signalsInRange}
              timeCursor={timeCursor}
              portfolioFocusOn={portfolioFocusOn}
            />
          )}
        </div>
      </div>
    </div>
  )
}
