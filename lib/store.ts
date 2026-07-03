import { create } from 'zustand'
import type { GraphEntity, RenderGraph, DistanceAxis } from './engine/types'
import type { NeighborInfo } from './engine/graph'
import type { GraphMetrics } from './engine/metrics'

export type FilterLens = 'all' | 'valuechain' | 'semantic' | 'geographic' | 'sector' | 'macro'

// V2 Foundation (§1.4) — shared time cursor, additive only.
export type TimeRangePreset = 'today' | 'week' | 'month' | 'quarter' | '6m'

interface MapStore {
  // graph state
  renderGraph: RenderGraph | null
  setRenderGraph: (g: RenderGraph) => void

  // selection
  selectedNodeId: string | null
  selectedEntity: GraphEntity | null
  selectedNeighbors: NeighborInfo[]
  selectNode: (id: string | null, entity: GraphEntity | null, neighbors: NeighborInfo[]) => void

  // highlight — set of node IDs in the active subgraph
  highlightedNodes: Set<string>
  setHighlightedNodes: (ids: Set<string>) => void

  // filter / lens
  activeAxis: FilterLens
  setActiveAxis: (a: FilterLens) => void

  // panel
  panelOpen: boolean
  setPanelOpen: (v: boolean) => void

  // hover
  hoveredNodeId: string | null
  setHoveredNodeId: (id: string | null) => void

  // takeaway card collapsed
  takeawayCollapsed: boolean
  toggleTakeaway: () => void

  // portfolio focus — dim everything not connected to your holdings
  portfolioFocusOn: boolean
  togglePortfolioFocus: () => void

  // camera navigation — set by any component, cleared by EconomicMap after animating
  pendingFocusNodeId: string | null
  focusNode: (id: string) => void
  clearPendingFocus: () => void

  // geographic exposure sub-filter (active when activeAxis === 'geographic')
  geoFilter: string | null
  setGeoFilter: (c: string | null) => void

  // signal-driven mode — map is pre-focused on the active takeaway signal
  activeSignalIdx: number
  setActiveSignalIdx: (i: number) => void
  signalFocusActive: boolean
  setSignalFocusActive: (v: boolean) => void

  // derived metrics (computed once on graph build, used by rendering + panels)
  graphMetrics: GraphMetrics | null
  setGraphMetrics: (m: GraphMetrics) => void

  // briefing day selection
  selectedDay: string
  setSelectedDay: (d: string) => void

  // V2 Foundation (§1.4) — shared time cursor, scrubs history.ts series
  // (themeConsensusHistory / thesisEvidenceHistory) clipped to points <= cursor.
  // null = latest/current (no clipping).
  timeCursor: { fy: number; fq: number } | null
  setTimeCursor: (c: { fy: number; fq: number } | null) => void
  // coarse selector for Pulse's top bar — 'today'/'week'/'month' filter
  // thesisValidationSignals by date (existing `date` field); 'quarter'/'6m'
  // additionally engage the timeCursor scrubber.
  timeRangePreset: TimeRangePreset
  setTimeRangePreset: (p: TimeRangePreset) => void

  // V2 Beliefs (§3.1) — onboarding banner shown once per session, above the
  // thesis board, when a portfolio exists. No backend persistence — this
  // just prevents the banner reappearing after the user dismisses it within
  // the current in-memory session (resets on full page reload).
  beliefsOnboardingSeen: boolean
  setBeliefsOnboardingSeen: (v: boolean) => void
}

export const useMapStore = create<MapStore>((set) => ({
  renderGraph: null,
  setRenderGraph: (g) => set({ renderGraph: g }),

  selectedNodeId: null,
  selectedEntity: null,
  selectedNeighbors: [],
  selectNode: (id, entity, neighbors) =>
    set({ selectedNodeId: id, selectedEntity: entity, selectedNeighbors: neighbors, panelOpen: !!id }),

  highlightedNodes: new Set(),
  setHighlightedNodes: (ids) => set({ highlightedNodes: ids }),

  activeAxis: 'all',
  setActiveAxis: (a) => set({ activeAxis: a }),

  panelOpen: false,
  setPanelOpen: (v) => set({ panelOpen: v }),

  hoveredNodeId: null,
  setHoveredNodeId: (id) => set({ hoveredNodeId: id }),

  takeawayCollapsed: false,
  toggleTakeaway: () => set((s) => ({ takeawayCollapsed: !s.takeawayCollapsed })),

  portfolioFocusOn: false,
  togglePortfolioFocus: () => set((s) => ({ portfolioFocusOn: !s.portfolioFocusOn })),

  pendingFocusNodeId: null,
  focusNode: (id) => set({ pendingFocusNodeId: id }),
  clearPendingFocus: () => set({ pendingFocusNodeId: null }),

  geoFilter: null,
  setGeoFilter: (c) => set({ geoFilter: c }),

  activeSignalIdx: 0,
  setActiveSignalIdx: (i) => set({ activeSignalIdx: i }),
  signalFocusActive: true,
  setSignalFocusActive: (v) => set({ signalFocusActive: v }),

  graphMetrics: null,
  setGraphMetrics: (m) => set({ graphMetrics: m }),

  selectedDay: '2026-06-30',
  setSelectedDay: (d) => set({ selectedDay: d }),

  timeCursor: null,
  setTimeCursor: (c) => set({ timeCursor: c }),
  timeRangePreset: 'today',
  setTimeRangePreset: (p) => set({ timeRangePreset: p }),

  beliefsOnboardingSeen: false,
  setBeliefsOnboardingSeen: (v) => set({ beliefsOnboardingSeen: v }),
}))
