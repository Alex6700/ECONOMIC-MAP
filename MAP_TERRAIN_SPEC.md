# Map Terrain Spec — five views replacing Map v2

## 0. Why

Map v2 (3-level circle-packing zoom) was reviewed live and rejected: "horribly
useless... eleven empty circles floating in the dark is a diagram of
nothing." The user approved five specific, distinct visualizations in
conversation (each has an approved widget mockup — screenshots exist in this
session's history, described precisely below). This spec is the build
contract. No more physics, no more empty circles — every view shows its
contents at rest, no click required to see *something* real.

**The five views become five tabs inside the existing `/map` route** — not
five separate top-level nav items. `AppNav`'s "Map" tab is unchanged; the
`/map` page itself gets an internal tab bar: `Theme cluster | Sector |
Geography | Value chain | Explore`. Default tab: `Theme cluster`.

Never modify: `components/EconomicMap.tsx`, `MapWrapper.tsx`,
`TakeawayCard.tsx`, `TopStrip.tsx`, `app/orbit/page.tsx` (Orbit, frozen).
Never modify Pulse/Beliefs/Threads files except adding "Open in Map" deep
links if genuinely needed (should already work via `?focus=`).

## 1. Retiring Map v2 (done once, before any view is built)

Delete: `components/map/MapCanvas.tsx`, `components/map/TerritoryBar.tsx`,
`components/map/MapLegend.tsx`.

In `lib/engine/mapLayout.ts`: **delete** `territoryLayout`, `clusterLayout`,
`TerritoryRegion`, `ClusterLayoutNode`, `REGION_BASE_RADIUS`,
`REGION_INTENSITY_SCALE`, `REGION_MARGIN`, `CLUSTER_THEME_RING_BASE`,
`CLUSTER_HOLDING_RING_BASE`, `CLUSTER_MIN_ARC_SPACING`, `ringRadiusFor` (all
were the old 3-level circle-packing canvas, now dead). **Keep and export**
`entityLayout` (reused verbatim by Explore's deepest level — centers a node
with neighbors radial, already correct, already verified deterministic).
**Keep** `TerritoryGroupingKey`, `SECTOR_TO_STAGE`, `ValueChainStage`,
`VALUE_CHAIN_STAGE_ORDER`, `topAncestorId` (all reused below). **Promote**
`buildRegionDefs` from private to exported — Sector/Geography/Value-chain
views all need "group holdings (+ their attributed themes) by X" and this
function already does it correctly and deterministically; do not
reimplement it.

In `lib/store.ts`: delete `mapZoomLevel`, `setMapZoomLevel`,
`mapTerritoryMode`, `setMapTerritoryMode`, `mapSelectedRegionId`,
`setMapSelectedRegionId`, `mapEvidenceOpen`, `setMapEvidenceOpen`, and the
`MapZoomLevel` type — all were Map-v2-only, unused by anything else (grep
confirms). Add one new field: `mapActiveTab: 'themeCluster' | 'sector' |
'geography' | 'valueChain' | 'explore'` (default `'themeCluster'`) +
`setMapActiveTab`. Keep `selectedNodeId`/`selectedEntity`/`selectNode`
(pre-existing, generic, reused by every view's click-through).

`app/map/page.tsx`: rewrite to render `TopStrip` + `AppNav` + a new
`components/terrain/TerrainTabs.tsx` (5-button tab bar reading/writing
`mapActiveTab`) + whichever view component is active. Preserve the
`?focus=<nodeId>` deep-link behavior: on load with that param, resolve the
entity, and if it's a theme -> switch to Theme cluster tab and select it; if
a holding -> switch to Sector tab and select it; otherwise default tab,
select it. (Best-effort routing — exact tab choice is not critical, but the
entity must end up selected somewhere so "Open in Map" from Pulse/Beliefs
never dead-ends.)

## 2. Shared building blocks (build once, reused by 2+ views)

### 2.1 `lib/engine/treemap.ts` (NEW)

A simple deterministic slice-and-dice treemap — NOT a full squarified
algorithm (unnecessary complexity for our item counts). Pure geometry, zero
iteration, zero randomness.

```ts
export interface TreemapItem { id: string; weight: number }
export interface TreemapRect { id: string; x: number; y: number; w: number; h: number }

// Lays out `items` within [0,width] x [0,height]. Alternates slice direction
// (horizontal cut, then vertical, then horizontal...) per recursion depth —
// simple, deterministic, produces reasonable aspect ratios for <= ~15 items
// per group (our scale). weight <= 0 items get a small fixed minimum area
// rather than collapsing to nothing.
export function treemap(items: TreemapItem[], width: number, height: number): TreemapRect[]
```

Also export a **grouped** variant used by every treemap view (groups stacked
in rows, each row's height proportional to its total weight, items packed
within each row via `treemap`):

```ts
export interface TreemapGroup { id: string; label: string; items: TreemapItem[] }
export interface TreemapGroupRect extends TreemapRect { groupId: string; groupLabel: string }
export function groupedTreemap(groups: TreemapGroup[], width: number, height: number): TreemapGroupRect[]
```

Call `groupedTreemap` twice with the same input in a throwaway verification
script and confirm byte-identical JSON output before moving on (same
determinism bar as everything else in this codebase).

### 2.2 `components/shared/EvidenceStrip.tsx` (NEW)

The bottom-docked evidence panel shown in the Theme-cluster mockup: a slim
horizontal bar (NOT a full drawer, NOT an overlay — an in-flow element that
pushes the canvas above it up, exactly like Map v2's old bottom-docked
EvidenceDrilldown did) showing: entity label, a small sparkline (reuse
`Sparkline.tsx` fed from `themeConsensusHistory`/`thesisEvidenceHistory` if
available), chorus summary line ("N voices Â· X converge, Y dissent"), one
synthesis sentence (`synthesisText[entityId]`, first sentence only — reuse
the `firstSentence` pattern from `StoryCard.tsx`, or import a shared helper
if you extract one), and two links: "Evidence" (expands the full
`EvidenceDrilldown` inline below the strip) and "Open in Threads" (link to
`/threads/<entityId>`). Props: `{ entityId: string; graph: EngineGraph;
metrics: GraphMetrics; onClose: () => void }`. Every terrain view (Theme
cluster, Sector, Value chain at minimum) uses this identical component for
its click-through — do not build a bespoke detail panel per view.

## 3. Theme cluster (build first — reference implementation)

**Approved mockup**: three stacked group rows ("AI AND TECH CAPEX", "ENERGY
AND COMMODITIES", "RATES, GEOPOLITICS AND CHINA"), each row a horizontal
strip of theme blocks. Block area = `themeIntensity` magnitude, block color
= `classifyMomentum` (heating = amber/warning, cooling = blue/accent, stable
= neutral gray, forming = dashed border + pro/purple tint). Each block shows:
theme label + momentum arrow, voice count + consensusShift, and up to 3
holding ticker chips (from `getNeighbors(graph, themeId)` filtered to
`type==='holding'`). A forming theme with no holdings renders as a dashed
dashed dark block with just "forming Â· <date>" (matches "AI drug discovery"
in the mockup). A theme with momentum "heating" but zero portfolio exposure
renders normally but its ticker-chip area is simply empty (no fake dashes
needed here — that empty-exposure emphasis is Sector view's job, not
Theme-cluster's).

**Groups** = top-level theme clusters (`topAncestorId`), same grouping
`buildRegionDefs('themeCluster', ...)` already computes — reuse it directly
for group membership, but note `buildRegionDefs` returns holding-attribution
too, which this view doesn't need; just take `.themeIds` per group.
**Within a group**, every theme in `themeIds` gets its own block (not just
top-level — sub-themes are the actual rendered units, matching the mockup
where "AI power demand", "Data centers", "Semis" are all children of the "AI
AND TECH CAPEX" cluster, not the cluster itself).

**Layout**: use `groupedTreemap` — one call per top-level cluster group,
`items = [{id: theme.id, weight: Math.max(themeIntensity(theme)*someScale,
minWeight)}]`, laid out in a fixed-width row per group, rows stacked
vertically, group row height proportional to `Σ weight` in that group
(clamp min/max row height for visual sanity, e.g. 80-140px).

**Click a block** -> mounts `EvidenceStrip` docked below the whole treemap
(not inline per-block — one strip, whichever block was last clicked,
consistent bottom position so the layout doesn't reflow blocks above).

**File**: `components/terrain/ThemeClusterView.tsx`.

## 4. Sector (parallel-buildable once shared pieces exist)

**Approved mockup**: treemap of *holdings* (not themes), grouped by sector.
Block area = market cap (`holdingRadius`'s underlying `marketCap` field, or
just raw `marketCap` as the treemap weight directly — simpler, and the
approved mockup's block-size differences track cap directly: NVDA/TSM huge,
CCJ tiny). Block color = `metrics.thematicExposure.get(holdingId)` (existing
metric, 0-1): >=0.65 -> success/bullish tint, 0.35-0.65 -> neutral, <0.35 ->
danger/bearish tint. Each block shows: sector name (as a small group header,
matching mockup's "SEMICONDUCTORS" / "UTILITIES" labels) + "N% bullish
exposure" line, then the holding tickers inside as sub-cells (see mockup:
NVDA+TSM share the Semiconductors block, sized relatively within it by their
own market cap).

**Groups** = `buildRegionDefs(graph, 'sector')` — reuse directly, gives you
sector -> holdingIds.

**Two-level treemap**: outer `groupedTreemap` call for sector rows (weight =
Σ marketCap of member holdings), then a nested `treemap` call per sector
group to place its individual holdings within that group's rect.

**Click a holding block** -> `EvidenceStrip` docked below (same component,
`entityId = holdingId`; note `EvidenceDrilldown`'s chartSeries is empty for
holdings by design per Phase 0 — `EvidenceStrip` must render gracefully
with no sparkline in that case, matching how `EvidenceDrilldown` already
handles it).

**File**: `components/terrain/SectorView.tsx`.

## 5. Geography (parallel-buildable)

**Approved mockup**: a ranked horizontal bar list, one row per country,
widest exposure on top. Bar length = % of portfolio market-cap-weighted
exposure to that country (use `Instrument.geoExposure` array â€” a holding
with `geoExposure: ['US','Taiwan','China']` and marketCap M contributes M to
*each* listed country's total, since it's real exposure to all of them, not
a split; then normalize each country's total by Î£ over all countries Ã—
listings â€” simplest honest approach, document the exact formula in a code
comment since it's a judgment call). Each row also gets a small badge naming
the geopolitical theme most relevant to that country (search `themes` for
ones whose label/description mentions the country, or hand-map a short
`COUNTRY_THEME_HINTS: Record<string,string>` table for the handful of
countries in this seed â€” e.g. `Taiwan -> 'T_TAIWAN'`, `China ->
'T_CHINACONSUMER'` â€” a hand-authored lookup is fine and honest here, do not
over-engineer a text-matching heuristic for ~7 countries) with that theme's
momentum arrow and color (success=green if momentum is bullish/heating in a
good-for-you direction... simplify: badge color = `classifyMomentum` color
mapping, badge text = theme label + arrow, exactly like the mockup's "18% Â·
Strait tension â–²" / "11% Â· Consumer weak â–¼"). Countries with no mapped
theme get a plain gray "no linked theme" badge (matches mockup's Denmark
row). Footer line: "`{summable %}`% of your book sits in countries with an
active geopolitical theme moving against them this quarter" â€” compute
honestly from momentum direction Ã— whether that direction is adverse (a
cooling/negative-consensus geopolitical theme counts as "moving against
you"; a heating one doesn't, since more attention on a risk theme isn't
inherently bad for the exposed country's businesses â€” use `consensusShift <
0` as "moving against" for simplicity, document the choice).

**Click a country row** -> `EvidenceStrip` for its linked theme (if any); if
no linked theme, do nothing (row isn't clickable, no `cursor:pointer`).

**File**: `components/terrain/GeographyView.tsx`.

## 6. Value chain (parallel-buildable)

**Approved mockup**: SVG, 4 fixed columns left-to-right (Upstream /
Midstream / Downstream / Financials, using existing `SECTOR_TO_STAGE` +
`VALUE_CHAIN_STAGE_ORDER`), holding nodes as rounded rects positioned within
their column (use `buildRegionDefs(graph, 'valueChain')` for stage
membership, then simple vertical stacking within each column â€” fixed slot
per holding, sorted by id for determinism), **real edges only**: for every
pair of holdings/themes where an actual `GraphEdge` connects them (directly,
or via a 1-hop theme intermediary â€” a holding in Upstream connected to a
theme connected to a holding in Midstream counts as a real chain link),
draw a bezier connector, `strokeWidth` scaled by edge strength (or the
weaker of the two hops' strengths if via a theme intermediary), with a small
text label naming the connecting theme (matches mockup's "copper demand
surge" / "grid buildout" labels on the connectors). **Do not draw an edge
that doesn't correspond to a real graph connection** â€” if a column pair has
no real link, no line, even if that leaves a node visually isolated in its
column (isolation is honest information, not a bug to paper over).

Columns should also allow theme intermediaries to render as small labels
*on the connector itself* (as in the mockup) rather than as their own boxes
â€” only holdings get boxes; themes are the edge labels. This keeps the
diagram at "N holdings" visual complexity, not "N holdings + M themes".

**Click a holding box** -> `EvidenceStrip` below the diagram.

**File**: `components/terrain/ValueChainView.tsx`.

## 7. Explore (build last, most novel, needs closest review)

**Approved mockups**: three zoom states of one mechanism â€” sector blobs
(labeled with company counts) -> zoomed into one sector, individual holding
dots packed within it -> zoomed into one holding, its people/themes radial
(this last state is exactly `entityLayout`, reused verbatim).

**Honesty constraint, stated explicitly in your final report**: this seed
dataset has only ~16 holdings and ~30 themes â€” nowhere near S&P scale. Build
the *mechanism* generically (N-level cluster tree + zoom-driven level
switch), not a special case for "16 items". Do NOT attempt true
viewport-culling / quadtree spatial indexing in this pass â€” that's
premature optimization against data we don't have; note it as future work
if the dataset ever grows to real S&P breadth. What you build must not be
dishonestly presented as "infinite scale" â€” it's a correct, generic
2-level-deep tree (sector -> holding -> entity-detail) that doesn't
hard-code assumptions that would break if a third grouping level (e.g.
sub-industry) were added later.

**Levels**:
- Level A (sector blobs): reuse `buildRegionDefs(graph, 'sector')` for
  membership; each blob's radius from `Math.sqrt(Î£ marketCap)`-ish scaling
  (bigger sectors bigger blobs, sublinear so one giant sector doesn't
  dwarf everything â€” use the same closed-form non-overlapping ring-packing
  approach that used to live in the deleted `territoryLayout`, but you may
  NOT import the deleted function â€” write a small fresh version, it's ~15
  lines of trig, already proven once in this codebase's history).
- Level B (holdings within a sector): individual holding nodes packed
  within the clicked blob's area â€” reuse the deleted `clusterLayout`'s ring
  idea freshly (angle-slot positions, `ringRadiusFor`-style spacing so
  labels don't collide) â€” again, small enough to rewrite rather than
  resurrect the deleted export.
- Level C (one holding's neighborhood): `entityLayout(graph, holdingId)` â€”
  literally the kept, exported function. No new code needed here.

**Interaction**: click a Level-A blob -> camera animates in (reuse
`react-force-graph-2d`'s `centerAt`/`zoom`, same library Map v2 already
used, same "set fx/fy immutably inside the node-construction map, never
mutate after" lesson from the Map v2 build â€” re-read that gotcha in
`~/.claude/projects/.../memory/project_economic_map.md`-equivalent context
if unsure, or just: compute positions once per level in a `useMemo`, assign
`fx`/`fy` inside the array-building code, never in a `useEffect` that
mutates existing node objects) -> Level B. Click a Level-B holding -> Level
C, dock `EvidenceStrip` below. Zoom out control / breadcrumb to go back up a
level. Free pan/zoom within a level via the library's built-in camera
controls (no custom gesture code needed).

**Search box**: a text input that fuzzy-matches holding ticker/name or theme
label across the *whole* dataset (not just the current level) and jumps
directly to Level C for that entity on submit â€” simple `.filter()` +
substring match is sufficient at this data size.

**File**: `components/terrain/ExploreView.tsx`.

## 8. Verification bar (every view)

`npx tsc --noEmit` clean. No new npm dependencies. No side drawers â€”
`EvidenceStrip` is the only detail surface, always bottom-docked in-flow.
Screenshot each view at 1440px and confirm: contents visible at rest (no
view requires a click to show *something* real), no motion/jitter (two
screenshots 500ms apart pixel-stable except deliberate hover/selection
state), clicking through to `EvidenceStrip` works and its "Open in Threads"
link is correctly formed.
