# V2 Spec — Pulse, Beliefs, Map+Threads on one shared Foundation

## 0. Why this document exists

V1 (Briefing/Theses/Map) proved the data model and the chain-rail pattern but
left three problems: (1) every card looks the same regardless of story type,
(2) side-drawers force horizontal scrolling and break flow, (3) the map is a
force-directed hairball with no zoom and no legible structure. This spec fixes
all three by building one shared Foundation that three instruments consume:

- **Pulse** (replaces Briefing) — orientation: what changed, sized/colored by
  evidence and momentum, scrubbable through time.
- **Beliefs** (replaces Theses) — conviction: your inferred worldview, tracked
  against evidence, with falsifiers and a "flip" view of the opposing case.
- **Map + Threads** (replaces Map) — depth: a genuinely zoomable, legible graph
  (Map) plus inline issue-tree drill-down (Threads) reachable from any entity.

Routes: `/briefing` keeps working but its content becomes Pulse. `/theses`
becomes Beliefs. `/map` becomes Map v2. `/threads/[entityId]` is new. `/orbit`
is untouched (historical baseline, never touch its files). AppNav labels
change to Pulse / Beliefs / Map, "Orbit v0" link stays.

Never modify: `components/EconomicMap.tsx`, `components/TakeawayCard.tsx`,
`components/TopStrip.tsx`, `app/orbit/page.tsx`. Extend `SoWhatPanel.tsx`,
`store.ts`, `lib/engine/*`, `lib/data/seed.ts` additively only — never remove
or restructure an existing export.

---

## 1. PHASE 0 — Foundation (build first, nothing else starts until this compiles)

### 1.1 The Evidence Layer

The single drill-down primitive every instrument reuses. It is not a
component — it's a data shape plus one rendering component.

```ts
// lib/engine/evidence.ts
export interface EvidenceBundle {
  entityId: string
  entityType: 'theme' | 'thesis' | 'holding'
  headline: string              // "AI capex cycle is heating up"
  chartSeries: QuarterPoint[]   // reuse history.ts shape — the chart IS the evidence summary
  voices: Array<{
    voiceId: string
    stance: 'supports' | 'refutes' | 'qualifies'
    quoteExcerpt: string        // <=140 chars, truncated with full text on hover title
  }>
  synthesis: string              // 2-3 sentences, hand-authored, "how to read these together"
  convergenceCount: number       // distinct companies among voices
  dissentCount: number           // voices with stance = 'refutes'
}

export function buildEvidenceBundle(
  entityId: string,
  graph: EngineGraph,
  metrics: GraphMetrics,
): EvidenceBundle
```

`buildEvidenceBundle` walks the graph edges from the entity to connected
voices (direct + 1-hop through themes for theses/holdings), pulls
`chartSeries` from `history.ts` (theme → `themeConsensusHistory`, thesis →
`thesisEvidenceHistory`), and reads `synthesis` from a new authored table:

```ts
// lib/data/synthesis.ts
export const synthesisText: Record<string, string> = {
  T_AIPOWER: "Three CEOs are independently confirming the same power constraint from three different vantage points — the chipmaker, the utility, and the uranium miner. When supply-side voices converge with demand-side voices without prompting each other, that's the strongest form of evidence this model can surface.",
  // ... one entry per theme/thesis that appears in Pulse or Beliefs v1
}
```

Component: `components/shared/EvidenceDrilldown.tsx` — renders inline
(accordion expand under the calling card, NEVER a side panel): chart at top,
synthesis paragraph, then a scrollable voice list (chorus — see 1.3), each
voice row click-through to the full quote (still inline, second-level
accordion, not a drawer). This component is used by Pulse cards, Beliefs
cards, and Threads nodes — build it once here.

### 1.2 The Distance Spec

One authoritative formula set. Write it as documented functions, not
scattered inline math — every consumer imports these, never reimplements.

```ts
// lib/engine/distance.ts

// Node size: log-scale, so a $3T company doesn't dwarf a $10B one into a dot.
export function holdingRadius(marketCapBn: number): number       // 5 + log10(max(mc,1)) * 5.0  [existing formula, just centralize it]

// Theme size/intensity: breadth × consensus, not raw impact alone.
export function themeIntensity(t: Theme): number                  // normalize(breadthIndustries) * 0.5 + normalize(|consensusShift|) * 0.5, sign-aware
export function themeRadius(t: Theme, portfolioWeightNorm: number): number // existing formula, centralized

// Semantic distance: claim co-occurrence, already partly built as holdingAffinity (Jaccard).
// Generalize it to any two entities that share connected themes.
export function semanticDistance(aId: string, bId: string, graph: EngineGraph): number // 1 - Jaccard(themeSet(a), themeSet(b))

// Momentum classification — drives color in Pulse's theme field.
export type Momentum = 'heating' | 'cooling' | 'stable' | 'forming'
export function classifyMomentum(history: QuarterPoint[], status: ThemeStatus): Momentum
```

Every place that currently computes a radius or a distance inline
(`EconomicMap.tsx`'s `nodeRadius`, `metrics.ts`'s Jaccard) keeps its own
copy for Orbit (untouched file) but Map v2 / Pulse / Threads must import
from `distance.ts`. Document the formulas as comments matching this spec
exactly so a future reader can verify without re-deriving.

### 1.3 The Chorus primitive

```ts
// lib/engine/chorus.ts
export interface ChorusEntry {
  voice: Voice
  stance: 'supports' | 'refutes' | 'qualifies'
  sequenceRank: number   // 0 = earliest chronologically among this entity's voices
}
export function buildChorus(entityId: string, graph: EngineGraph): ChorusEntry[]
// stance inference: edge.sign === 'positive' -> supports, 'negative' -> refutes,
// 'neutral' -> qualifies. sequenceRank from voice.ts ascending.
```

Rendered as a vertical list of avatar + one-line claim, ordered by
`sequenceRank`, with a small "+N more voices" affordance if > 4, and a
convergence/dissent summary line at top ("14 voices, 12 converge, 2 dissent").

### 1.4 Shared time cursor

```ts
// lib/store.ts additions (additive only)
timeCursor: { fy: number; fq: number } | null   // null = latest/current
setTimeCursor: (c: { fy: number; fq: number } | null) => void
timeRangePreset: 'today' | 'week' | 'month' | 'quarter' | '6m'
setTimeRangePreset: (p: ...) => void
```

`timeCursor` scrubs `history.ts` series (clip each series to points `<=
cursor`). `timeRangePreset` is the coarse selector Pulse's top bar shows;
"today"/"week" have no history granularity (data is quarterly) so they
filter `thesisValidationSignals` by `date` as V1 already does — only
"quarter"/"6m" engage the scrubber. Do not fabricate daily/weekly granularity
data; the scrubber operates at the grain the data actually has (quarters),
and "today/week/month" are signal-date filters on top of the existing 3-day
seed. Increase seed signal dates from 3 days to include a wider spread (see
1.5) so "month" filter has something to show.

### 1.5 Seed data extensions (additive)

- Add `sequenceRank` derivability: voices already have `ts` (ISO date) —
  no schema change needed, `chorus.ts` derives rank by sorting `ts`.
- Add 2-3 more voices for `T_AIPOWER` and `T_RATES` specifically, so the
  "31 voices" chorus example is real for at least one theme used in Pulse
  Phase 1 acceptance testing. Reuse existing companies/speakers pattern.
  Target: at least one theme with >= 8 connected voices (via 1-hop through
  shared holdings/theses) to prove the chorus UI at scale.
- Populate `lib/data/synthesis.ts` for every theme/thesis that Phase 1 and
  Phase 2 acceptance criteria reference by id (list given in those sections).

### Phase 0 acceptance

- `npx tsc --noEmit` clean.
- A throwaway console test (or a temp page) proving `buildEvidenceBundle('T_AIPOWER', ...)` returns a non-empty `voices` array and non-empty `synthesis`.
- No visual UI required for this phase — it's the substrate.

---

## 2. PHASE 1 — Pulse (`/briefing` route, replaces Briefing content)

### 2.1 Layout

Keep `TopStrip` + `AppNav`. Below: a top control bar, then a two-column body
(main column + right rail), matching Briefing's existing shell proportions
(main ~860px, rail ~280px) so we're not fighting the existing CSS grid.

### 2.2 Top control bar (replaces DayNav)

```
[ Today ] [ Week ] [ Month ] [ Quarter ] [ 6M ]         ▶ (play button)
──────●───────────────────────────────────────  (scrubber track, only
                                                   enabled/visible for
                                                   Quarter/6M presets)
[toggle] Through my portfolio
```

- Preset buttons filter `thesisValidationSignals` by date range (Today =
  latest date only, Week/Month = widen the date filter using existing
  `date` field, matching what data exists — do not overclaim ranges the
  seed can't support; if seed only spans 3 days, Week/Month/Quarter should
  gracefully collapse to "all available signals" rather than showing empty
  states — implement `resolveDateRange(preset, availableDates)` that clamps).
- Quarter/6M presets additionally show the scrubber, bound to `timeCursor`,
  dragging it updates `themeConsensusHistory`/`thesisEvidenceHistory` clipped
  series feeding the theme field (2.3) and any chart shown.
- Play button animates `timeCursor` through available quarters over ~4s,
  respecting `prefers-reduced-motion` (skip animation, jump to end).
- Portfolio toggle is the existing `portfolioFocusOn` store flag, relabeled.

### 2.3 Theme field (replaces the flat signal list as the top visual)

A CSS grid of theme cards (NOT a canvas/force layout — deterministic grid,
reuses the "compare options" card-grid shape already proven in Theses).
Populate from `themes` filtered to those with an edge (direct or 1-hop) to a
portfolio holding, OR appearing in the current day's ranked signals, ranked
by `themeIntensity()` (Distance Spec) descending. Grid: `repeat(auto-fit,
minmax(220px, 1fr))`.

Each theme card:
- Label, momentum badge (heating▲/cooling▼/stable/forming — from
  `classifyMomentum`), voice count, sparkline of `themeConsensusHistory`
  clipped to `timeCursor`.
- Click → expands the Evidence Layer drilldown INLINE below the card (grid
  item grows to full row width, other cards reflow below) — this satisfies
  "click and see the underlying 31 voices and the synthesis," and satisfies
  "no side drawers." Use CSS grid `grid-column: 1 / -1` on the expanded
  card plus a smooth height transition.
- Portfolio-impact footer chip when the theme connects to a held instrument
  (ticker + direction arrow), always visible, not just on hover.

### 2.4 Ranked delta rail (right column, was ImpactSummary)

Typed cards, one per ranked signal for the current date range, each with an
explicit type badge (reuse `ranking.ts`'s existing scoring, add a `storyType`
classifier):

```ts
// lib/engine/ranking.ts addition
export type StoryType = 'macro' | 'chorus' | 'divergence' | 'far_connection' | 'portfolio'
export function classifyStoryType(signal: ThesisValidationSignal, score: SignalScore, graph: EngineGraph): StoryType
// macro: chain[0] is a voice whose company is a central bank / gov body (Federal Reserve, etc.)
// chorus: >=3 voices connected to the lead theme (from chorus.ts)
// divergence: chorus.ts finds both supports and refutes stances on the same theme
// far_connection: score.farConnection === true (existing)
// portfolio: none of the above, default fallback when signal directly touches >=1 held instrument
```

Card visual signature per type (this is the fix for "everything looks the
same"):
- **macro**: a small horizontal tape-delta bar (before→after value, e.g. a
  rate or index level) + transmission arrow into affected sectors.
- **chorus**: stacked avatar row (up to 4 + "+N"), convergence count badge.
- **divergence**: two-column split, supports on left / refutes on right,
  balance bar between them.
- **far_connection**: reuse existing `ChainRail` component as-is (already
  correct) — the chain-rail IS this story type's signature visual.
- **portfolio**: evidence-bar before→after (existing thesis chip pattern
  from `ChainRail`, extracted into its own small component
  `components/shared/EvidenceBar.tsx` so it's reusable outside ChainRail).

Every card, regardless of type, ends with an "IMPACT ON YOU" footer row
(ticker chips with arrows) whenever `portfolioFocusOn` data exists for it —
this is universal, not type-specific.

Clicking any card opens its Evidence Layer drilldown inline (same mechanic
as 2.3), never a drawer. "Open in Map" links to `/map?focus=<nodeId>` as V1
already does — keep that wire intact, and additionally add "Open in Threads"
linking to `/threads/<nodeId>` (new, see Phase 4) so the reconnection the
user asked for exists on both instruments.

### 2.5 Zero-truncation rule (applies everywhere in Pulse)

No `slice(0, N) + '…'` on any headline, title, or "so what" sentence in
Pulse. If a container is too narrow, wrap the text (`white-space: normal`,
`overflow-wrap: break-word`) rather than truncate. Truncation is only
acceptable on: (a) tooltip-only secondary labels where the full text is
available via native `title` attribute AND the truncated form is still a
complete word boundary, never mid-word/mid-sentence. Audit every existing
`.slice(...) + '…'` call added during the Briefing build and remove/replace
per this rule unless it meets exception (a).

### Phase 1 acceptance

- `npx tsc --noEmit` clean.
- Screenshot at 1440px: theme field shows >= 6 cards, at least one shows a
  heating badge with sparkline.
- Click a theme card → inline drilldown shows chart + >= 3 chorus voices +
  synthesis paragraph, no page navigation, no right-side panel appears.
- Right rail shows at least 3 distinct story types with visually distinct
  card signatures (screenshot comparison).
- No visible truncated mid-sentence text anywhere on the page at 1440px and
  at 1200px.
- Scrubber drag on Quarter preset visibly changes at least one sparkline.

---

## 3. PHASE 2 — Beliefs (`/theses` route, replaces Theses content)

### 3.1 Onboarding moment (first thing on the page, dismissible, persists via store)

If `portfolioFocusSet` (existing) is non-empty, show a banner above the
board, once per session (`store.ts` addition: `beliefsOnboardingSeen:
boolean`):

> "Based on your portfolio, here's the worldview you're implicitly betting
> on:" followed by chips for the 2-3 theses whose `themeIds` overlap most
> with held instruments' connected themes (reuse `portfolioWeight` metric).
> Each chip: "Keep" / "Edit" / "Dismiss" — Keep and Dismiss just close the
> banner (no real persistence layer exists — this is a UI moment, not a
> backend write); Edit scrolls to that thesis card.

### 3.2 Thesis card rebuild (full rebuild per spec, not incremental)

Replace the current grid-of-stat-cards with cards structured as a **gauge
pair**, since the core question is "conviction vs evidence, diverging or
not":

- Header: title, direction/status badges (existing).
- Twin horizontal gauges, conviction above evidence, same 0-100 scale,
  visually paired (aligned start point) so the gap between them is a visible
  gap in the layout, not just two numbers — this is the single most
  important visual in Beliefs. Gap >= 25pts gets a connecting bracket + label
  ("conviction ahead by Npts" / "evidence ahead by Npts").
- `EvidenceTrend` sparkline (existing component, keep) sits directly under
  the gauges, click expands full Evidence Layer inline (chart + chorus +
  synthesis) — same drilldown mechanic as Pulse, reusing
  `EvidenceDrilldown.tsx` from Phase 0. NOT a side drawer — full rebuild
  explicitly drops the drawer pattern for this page.
- **Falsifiers** section (new): 1-2 authored bullet points per thesis of
  "what would prove this wrong" (new seed table `lib/data/falsifiers.ts:
  Record<thesisId, string[]>`), each with a live status: does any theme in
  `themeIds` currently show `consensusShift < 0`? If yes, badge "watch: X is
  trending against you" next to that falsifier.
- **Strongest challenge** (existing logic, keep) — the bearish voice with
  max impact×confidence, unchanged.
- **Flip view**: a toggle button "Flip — see the opposing case" that
  re-renders the chorus (3.0/Phase 0's `buildChorus`) filtered to
  `stance==='refutes'` only, sorted by voice impact, with a one-line
  reframed headline ("If this thesis is wrong, it's because...").

### 3.3 Layout

Keep the 2-column card grid from V1 (`repeat(auto-fit, minmax(480px, 1fr))`
roughly — check existing CSS), onboarding banner full-width above it.

### Phase 2 acceptance

- `npx tsc --noEmit` clean.
- Onboarding banner appears on first load when portfolio exists, dismissable,
  does not reappear after dismiss within the session.
- Every thesis card shows twin gauges with a visible bracket+label when gap
  >= 25pts (verify against TH_ENERGY: conviction 80 vs evidence 0 → must show
  bracket).
- Clicking "Flip" on TH_ENERGY shows at least one refuting voice (Jerome
  Powell via the Higher-for-Longer signal, or equivalent authored voice) —
  if no direct refuting voice edge exists yet, Phase 0's seed extension (1.5)
  must add one so this is not an empty state.
- No right-side drawer appears anywhere on this page.

---

## 4. PHASE 3 — Map v2 (`/map` route, replaces Map content — biggest lift)

### 4.1 Why Orbit's force layout fails, restated as requirements

Force layout fails because: physics is nondeterministic (can't be
art-directed), there is no semantic zoom (every zoom level shows the same
63 nodes at different sizes), and there's no territory control (sector
grouping is baked into fixed angles, not chosen by the user). Map v2 fixes
all three:

### 4.2 Semantic zoom levels (deterministic, NOT physics-driven)

Three fixed layout modes switched by zoom level (continuous zoom gesture,
snapping layout at thresholds — like a real map, not three separate pages):

- **Level 1 — Territory** (zoomed out, default entry): large regions, one
  per grouping key (see 4.3), each drawn as a labeled rounded-rect region
  sized by `Σ themeIntensity` of its members, with a single aggregate stat
  (e.g. "AI & Tech Capex — 94 companies, +8 consensus"). No individual
  nodes visible. Click a region → zoom to Level 2 for that region.
- **Level 2 — Cluster**: the clicked region's themes + connected holdings,
  laid out on a deterministic radial grid (fixed angle slots per node,
  computed once, NOT force-simulated — reuse the angle-bucketing math
  already written for Orbit's sector positions but make it the primary
  layout, not a physics seed). Click a node → Level 3.
- **Level 3 — Entity**: single node centered, its direct neighbors arranged
  radially around it (this is functionally the existing `SoWhatPanel`
  connections list, but rendered spatially instead of as a list), with an
  "Open evidence" button triggering the same `EvidenceDrilldown` inline
  panel used everywhere else (docked at the bottom of the canvas, not a
  side drawer — full-width inline panel that pushes the canvas up).

Zoom/pan: use the existing `react-force-graph-2d` instance's camera controls
(`centerAt`, `zoom`) driven by scroll-wheel and pinch, but the *node
positions themselves* are NOT simulated — set every node's `fx`/`fy` from
the deterministic layout function for the current level before render, so
there is no physics jitter. This is a significant behavior change from
Orbit; do not import Orbit's force-config code, write fresh layout functions
in `lib/engine/mapLayout.ts`.

### 4.3 Territory reconfiguration control

A control bar above the canvas: `[Sector] [Geography] [Theme cluster]
[Value chain]` — changes the Level 1 grouping key and therefore which
regions exist and which theme/holding lands in which region. Sector and
Geography group holdings by `Instrument.sector`/`.geography` (existing
fields). Theme cluster groups by top-level theme (`Theme.parentId === null`
or the theme itself if it has no parent). Value chain buckets by
`VALUECHAIN_Y`-style ordering repurposed as discrete stages instead of
continuous Y (Upstream → Midstream → Downstream → Financials, 4 buckets).

### 4.4 Legend and signal-flow overlay, simplified

V1's legend/signal-flow controls are correct in concept but unclear in
execution per user feedback. Reduce to: a single always-visible mini-legend
(4 node-type dots, no separate "signal flow" section — axis colors only
appear on edges when hovered/selected, with an inline tooltip naming the
axis, rather than a permanent legend entry).

### Phase 3 acceptance

- `npx tsc --noEmit` clean.
- Level 1 screenshot: distinct labeled regions, no individual nodes visible,
  no motion/jitter (two consecutive screenshots 500ms apart are pixel-stable
  except for any intentional hover state).
- Clicking a region transitions to Level 2 showing that region's themes and
  holdings on a fixed, non-overlapping grid (no two node labels overlap at
  1440px).
- Switching territory mode from Sector to Geography visibly regroups Level 1
  regions (screenshot diff).
- Clicking a Level 2 node reaches Level 3 and an inline evidence panel opens
  at the bottom of the canvas — not a side drawer.
- Deep link `/map?focus=<nodeId>` still works, landing directly at Level 3
  for that node (V1 behavior preserved).

---

## 5. PHASE 4 — Threads (`/threads/[entityId]`, new)

### 5.1 Purpose

The generalized issue-tree drill-down: "why" and "what's connected
sideways," reached from any entity (Pulse card, Beliefs card, Map Level 3
node) via "Open in Threads." This absorbs and generalizes the existing
`ChainRail` concept from a fixed causal chain into an open-ended tree the
user drills through by hand.

### 5.2 Structure

- Root node = the entity, rendered as a header card with its Evidence Layer
  drilldown available (chart + chorus + synthesis) but collapsed by default.
- **Vertical axis (drill deeper)**: child rows below the root are its direct
  graph neighbors of "deeper" types (theme → sub-theme, thesis → theme,
  holding → theme), each collapsed to a one-line summary
  (label + momentum badge), click expands its own children below it,
  indentation increases per level (accordion tree, plain nested `<div>`s
  with `padding-left` per depth — no external tree library).
- **Horizontal axis (bridge sideways)**: each expanded node shows a
  "Related themes →" chip row alongside its children — these are OTHER
  themes sharing >= 0.3 `semanticDistance` (Distance Spec) — clicking one
  navigates (`router.push`) to `/threads/<thatThemeId>`, making the
  sideways move a full navigation (breadcrumb trail accumulates at the top
  of the page: "AI Power Demand > Nuclear Renaissance > Grid
  Modernization", each crumb clickable to jump back).
- No node ever opens a side drawer; expansion is always inline within the
  tree's own column, which is capped at ~760px so it reads as a single
  scannable document, matching the "everything in the main screen, usable
  immediately" requirement.

### 5.3 Route and data

```
app/threads/[entityId]/page.tsx
```
Server component wrapper resolving `entityId` → redirect to `/map` with a
toast-equivalent inline error banner if not found (no hard 404 for a demo
app). Client component `components/threads/ThreadTree.tsx` does the actual
rendering, reusing `getNeighbors`, `semanticDistance`, and
`EvidenceDrilldown` from Phase 0/existing engine — no new graph traversal
logic beyond what 4.2's `semanticDistance` already provides.

### Phase 4 acceptance

- `npx tsc --noEmit` clean.
- Navigate to `/threads/T_AIPOWER`: root card + at least 2 levels of
  vertical children reachable by click, at least one horizontal "Related
  themes" bridge visible and clickable.
- Clicking a horizontal bridge navigates to the new entity's Threads page
  and the breadcrumb trail shows both entities.
- "Open in Threads" links added to: Pulse cards (2.4), Beliefs cards (3.2),
  Map Level 3 evidence panel (4.2).

---

## 6. Build order and dependency notes for the implementing agent(s)

Strict sequence — each phase's agent must NOT start until the previous
phase's `npx tsc --noEmit` is clean and its acceptance criteria are
manually verified (screenshots) by the orchestrating session, not
self-certified by the phase's own agent.

1. Phase 0 (Foundation) — no visual UI, pure data/engine layer + one shared
   component (`EvidenceDrilldown.tsx`) built but not yet wired into any page.
2. Phase 1 (Pulse) — first consumer of Phase 0, proves `EvidenceDrilldown`
   and `distance.ts`/`chorus.ts` end-to-end.
3. Phase 2 (Beliefs) — second consumer, reuses everything from Phase 0,
   adds `falsifiers.ts` seed table.
4. Phase 3 (Map v2) — biggest lift, adds `mapLayout.ts`, reuses
   `EvidenceDrilldown` for Level 3.
5. Phase 4 (Threads) — last, reuses `semanticDistance` + `EvidenceDrilldown`
   + wires "Open in Threads" links back into Phases 1-3.

Each phase agent commits on branch `v2-instruments` with a message
identifying the phase, ending with `Co-Authored-By: Claude <noreply@anthropic.com>`.
No new npm dependencies in any phase — all charts/sparklines/trees are
hand-rolled SVG/CSS, consistent with the Briefing build.
