# Economic Map — V1 Front-End Spec (variant: BRIEFING)

**Audience:** the implementing Claude session. Follow this document exactly. Where it is silent, prefer the simplest deterministic solution and match existing code style.

**Before writing any code:** read `AGENTS.md` — this repo runs Next.js 16 with breaking changes vs. your training data. Read the routing/App Router guide in `node_modules/next/dist/docs/` before touching `app/`. Run `npx tsc --noEmit` after every step; it must stay clean. Verify visually with the preview server (`.claude/launch.json`, name `economic-map`, port 3001).

---

## 0. Why this exists (context for the implementer)

The product promise: *every day, understand what happened in the market through the words of management, and why it matters to you — surfacing connections that are far apart.*

The current UI (now called **Orbit**) makes a force-directed graph the hero. That fails structurally: the unit of value is a **story** (voice → themes → your holdings/theses), stories are sequences, and force graphs have no reading order, no determinism, and no time axis.

**Briefing** inverts this: the hero is a daily brief of ranked signal stories, each rendered as a deterministic left→right **chain rail**. The force map is demoted to an Explore tab. Theses become a board that accumulates evidence over time and visibly challenges the user's beliefs.

### Variant naming (used by the product owner in conversation)
| Name | What | URL |
|---|---|---|
| **Orbit** | Current map-hero build, frozen as baseline | `/orbit` |
| **Briefing** | This spec: narrative-first daily brief | `/briefing` (app default) |
| **Theater** | Reserved (guided map walkthrough) — DO NOT BUILD | — |

---

## 1. Information architecture

```
app/
  layout.tsx                 — keep global (TopStrip stays here or in each page as today)
  page.tsx                   — redirect to /briefing
  orbit/page.tsx             — EXACT copy of current app/page.tsx content. Do not modify its components.
  briefing/page.tsx          — Today feed (hero)
  theses/page.tsx            — Thesis board
  map/page.tsx               — Explore map
components/
  nav/AppNav.tsx             — top tab bar: Briefing · Theses · Map, plus a small muted "Orbit v0" link on the right
  briefing/SignalFeed.tsx
  briefing/SignalCard.tsx
  briefing/ChainRail.tsx
  briefing/ImpactSummary.tsx
  briefing/DayNav.tsx
  theses/ThesisBoard.tsx
  theses/ThesisCard.tsx
  theses/EvidenceTrend.tsx
  shared/EntityDrawer.tsx    — right-side overlay drawer reusing SoWhatPanel's content components
  shared/Sparkline.tsx       — tiny SVG line, no deps
  shared/StatusPill.tsx
lib/
  engine/ranking.ts          — NEW: signal relevance + distance scoring
  data/history.ts            — NEW: 6 quarters of simulated thesis/theme history
```

Rules:
- `AppNav` renders on `/briefing`, `/theses`, `/map` — NOT on `/orbit` (Orbit keeps its original chrome).
- Existing files `lib/engine/{graph,metrics,types}.ts`, `lib/data/seed.ts` may only be extended, never restructured. `components/TakeawayCard.tsx` is legacy — ignore it.
- No new npm dependencies. Sparklines and connectors are hand-rolled SVG.

---

## 2. Data layer additions (do this first)

### 2.1 More signals (`lib/data/seed.ts`)
`thesisValidationSignals` currently holds 3 signals for one day. Extend to **3 days** (`2026-06-30`, `2026-06-29`, `2026-06-28`), 3–4 signals per day, reusing existing node IDs. Requirements:
- ≥ 1 signal with a chain of ≥ 4 steps crossing ≥ 3 sectors (the "far connection" showcase — e.g. a shipping/geopolitics voice → Middle East Shipping Risk → supply chain theme → LVMH or MAERSK-B).
- ≥ 2 signals with `status: 'challenged'` (the product must be seen challenging beliefs, not just confirming them).
- Every signal's `chain` steps must reference existing node IDs; every `affectedHoldings` ticker must exist in `holdings`.

### 2.2 History (`lib/data/history.ts`)
```ts
export interface QuarterPoint { fy: number; fq: number; value: number }
export const thesisEvidenceHistory: Record<string, QuarterPoint[]>   // thesisId → 6 quarters, value = evidence 0–1
export const themeConsensusHistory: Record<string, QuarterPoint[]>   // themeId  → 6 quarters, value = consensusShift
```
Hand-author plausible trajectories (e.g. nuclear thesis evidence climbing 0.35 → 0.74; a challenged thesis declining). **Constraint:** the final quarter's value for each thesis must equal `computeMetrics(...).evidenceScore.get(thesisId)` (±0.02) so trend lines agree with bars. Tune by hand.

### 2.3 Ranking (`lib/engine/ranking.ts`)
```ts
export interface SignalScore {
  relevance: number        // 0–1, sort key
  hops: number             // chain.length - 1
  sectorsCrossed: number   // distinct sectors among holdings adjacent to chain nodes + affectedHoldings
  farConnection: boolean   // hops >= 3 && sectorsCrossed >= 2
  evidenceDelta: number    // signed change of thesis evidence vs previous quarter (from history)
  portfolioImpact: number  // 0–1 normalized
}
export function scoreSignal(s: ThesisValidationSignal, graph: EngineGraph, metrics: GraphMetrics): SignalScore
export function rankSignals(signals: ThesisValidationSignal[], ...): Array<{ signal; score }>  // per-day, desc by relevance
```
Formula (normalize each component to [0,1] across the day's signals before blending):
```
relevance = 0.45 * portfolioImpact + 0.30 * |evidenceDelta| + 0.25 * distance
portfolioImpact = Σ impact of affectedHoldings where inPortfolio
distance = min(1, (hops - 1) / 4) * 0.6 + min(1, (sectorsCrossed - 1) / 3) * 0.4
```

---

## 3. Page: `/briefing` (Today — the hero)

### 3.1 Layout
```
┌──────────────────────────────────────────────────────────────────────┐
│ TopStrip (market data, unchanged)                                    │
│ AppNav:  ● Briefing   Theses   Map                        Orbit v0   │
├───────────────────────────────────────────────┬──────────────────────┤
│ DayNav:  ‹  Tuesday, Jun 30 2026  ›           │  ImpactSummary       │
│          "4 signals from 12 earnings calls"   │  (sticky right rail, │
│                                               │   280px)             │
│ SignalCard #1  (auto-expanded)                │                      │
│ SignalCard #2  (collapsed)                    │                      │
│ SignalCard #3  (collapsed)                    │                      │
│ SignalCard #4  (collapsed)                    │                      │
└───────────────────────────────────────────────┴──────────────────────┘
```
Feed column max-width 860px, centered-left. Background: flat `#050512`. **No nebula glows, no particles, no blobs on this page** — typography-led calm; the visual drama lives inside chain rails only.

### 3.2 SignalCard
Collapsed state (72–90px tall):
```
[VALIDATED] [LONG] [⚡ FAR CONNECTION · 4 hops · 3 sectors]   Q2 FY26 · Jun 30
AI capex → nuclear → your CCJ & NEE positions                       (15px/700)
So what: Validates your Nuclear thesis — evidence 61% → 74%. CCJ ↑ NEE ↑
Jensen Huang → AI Power Demand → Nuclear Renaissance → CCJ · NEE     (mini text chain, 11px muted)
```
- Status pill colors: validated `#34d399`, challenged `#f87171`, neutral `#94a3b8`. FAR CONNECTION badge only when `score.farConnection`, amber `#fbbf24`.
- The **"So what" line is mandatory and always visible** — build it from `signal.status`, thesis title, evidenceDelta (from history), and affected tickers with ↑↓ arrows. This line is the product.
- Click anywhere on the card header toggles expansion. Signal #1 of the day starts expanded.

Expanded adds: **ChainRail** (§3.3), then `signal.summary` paragraph (13px, `#94a3b8`, max 3 lines), then footer: source line (`earnings call · Jensen Huang, NVIDIA, Q2 FY26`) + right-aligned link **"Open in Map →"** (§5).

### 3.3 ChainRail — the signature component
A deterministic left→right diagram of the chain. DOM chips absolutely positioned on a fixed internal coordinate system, with one SVG underlay for connectors. Container: width 100% of card (~800px), height **fixed 250px**.

Columns, left to right:
1. **SOURCE** (x=0, width 190): Voice chip — avatar initials circle (26px, `avatarColor`), name 13px/600, role · company 10px muted. Below the chip, the quote in italic 11px, max 2 lines, quotation marks.
2. **One column per intermediate chain step** (themes, occasionally holdings mid-chain), width 160 each: Theme chip — label 12px/600, `StatusPill` (forming/building/established/fading), 44×14 `Sparkline` of `themeConsensusHistory`, small ⚠ icon if `conflictScore > 50` (title tooltip "contested — conflicting voices").
3. **IMPACT** (rightmost, width 190): affected holding chips stacked (ticker 13px/700 colored by direction: up `#34d399`, down `#f87171`, watch `#fbbf24`; "● yours" 9px dot-label when `inPortfolio`), and at the column bottom the **thesis chip**: title, evidence bar (fill = current evidence, a thin marker at previous quarter's value so the delta is visible), `+13pts` / `−8pts` delta label.

Vertical placement rules (deterministic, no physics):
- Single node in a column → center at y=110.
- k nodes in a column → distribute at y = 110 ± 34·(i − (k−1)/2).
- Impact holdings stack from y=36 with 56px step; thesis chip spans the column at y=196.

Connectors (SVG underlay):
- Cubic bezier from right edge midpoint of chip A to left edge midpoint of chip B; control points at horizontal midpoint.
- Stroke: signal status color at 55% opacity, width 1.5, arrowhead (5px triangle) at target.
- **Mechanism label on every hop**: 10px `#94a3b8`, centered at the connector's horizontal midpoint, alternating above/below the path to avoid collisions; truncate at 44 chars with full text in a `title` tooltip. Source: `edges` mechanismText for that pair when an edge exists, else derive a short phrase from `signal.mechanism`.
- On expand, animate draw-on once: `stroke-dasharray` transition, 500ms, staggered 120ms per hop, left to right. No looping animation.

Interactions: every chip is clickable → opens `EntityDrawer` (§6) for that node. Hover chip → subtle border-brightening only.

### 3.4 DayNav
`‹ date ›` arrows step through the distinct dates present in `thesisValidationSignals` (desc). Subtitle: "N signals from M earnings calls" (M = distinct voice companies among that day's chains; slightly inflated static copy is fine). Selected day in a new store field: `selectedDay: string`, `setSelectedDay`.

### 3.5 ImpactSummary (right rail, 280px, sticky)
Four compact blocks for the selected day, derived from ranked signals + metrics:
1. **Theses today** — one row per thesis touched: title, status pill, evidence delta (`61% → 74%`).
2. **Holdings touched** — ticker chips with ↑↓, from all affectedHoldings, deduped.
3. **Biggest mover** — the thesis with max |evidenceDelta|, one sentence.
4. **Far connections** — count + one-line description of the farthest chain.

---

## 4. Page: `/theses` (the belief board)

Grid of ThesisCards, 2 columns, max-width 1100px. One card per thesis:

```
┌────────────────────────────────────────────────┐
│ Nuclear renaissance is real      [LONG] [VALIDATED] │
│ Conviction  ███████████████░░░░  90%           │  ← thesis.conviction
│ Evidence    ████████████░░░░░░░  74%  (+13 QoQ)│  ← metrics.evidenceScore
│ ⚠ conviction ahead of evidence by 16pts        │  ← only when |gap| ≥ 25pts; wording flips by sign
│ Evidence trend (6Q)   [EvidenceTrend 220×48]   │
│ ── STRONGEST CHALLENGE ─────────────────────── │
│ (JD) Jamie Dimon · JPMorgan                    │
│ "…rate path makes 20-year infra bets riskier…" │
│ Themes: [Nuclear Renaissance ●building] [AI Power Demand ●established]
│ Positions: CCJ ● yours   NEE ● yours           │
└────────────────────────────────────────────────┘
```
- **Strongest challenge** selection: among voices connected (via any edge, or via shared theme) to the thesis's themes, pick the one with `direction === 'bearish'` and max `impact × confidence`; render avatar, name·company, 2-line quote. If none exists, render "No credible challenge on record this quarter — be suspicious." (muted italic). This block is mandatory — the product must visibly challenge beliefs.
- Gap annotation: `conviction − evidence ≥ 25pts` → "⚠ conviction ahead of evidence by Xpts" (amber); `evidence − conviction ≥ 25pts` → "evidence ahead of your conviction by Xpts — size up?" (green).
- `EvidenceTrend`: SVG line of `thesisEvidenceHistory`, dots on quarters, last point emphasized, quarter labels `Q1'25…Q2'26` at 9px.
- Card click (outside the challenge quote) → `EntityDrawer` with existing `ThesisContent`.

---

## 5. Page: `/map` (Explore)

Mount existing `MapWrapper` + `SoWhatPanel` + `HoldingsStrip` (no `SignalPanel`). On mount set `signalFocusActive = false`.
Deep link: support `?focus=<nodeId>` — on mount, run the same logic as `window.__mapClickNode` (highlight subgraph + select + camera). "Open in Map →" on a SignalCard links to `/map?focus=<last chain step's node id>`.
Do not otherwise modify map components in this pass.

---

## 6. Shared: EntityDrawer

Right-side overlay drawer (width 400px, slides over content, scrim click closes). Internally reuse SoWhatPanel's content components (`VoiceContent`, `ThemeContent`, `ThesisContent`, `HoldingContent`) — export them from `SoWhatPanel.tsx` and pass `metrics` from the store. Compute `neighbors` via `getNeighbors`. Keep the existing Connections list. The drawer must not navigate the page; neighbor clicks re-target the drawer.

---

## 7. Design tokens

| Token | Value |
|---|---|
| bg | `#050512` |
| card bg | `#0b0b1e` |
| card border | `#1e1e35` (1px), hover `#2a2a4a` |
| text primary / secondary / muted | `#e2e8f0` / `#94a3b8` / `#64748b` |
| validated / challenged / neutral | `#34d399` / `#f87171` / `#94a3b8` |
| far-connection amber | `#fbbf24` |
| node type colors | keep existing (`NODE_COLORS` in EconomicMap) |
| font | Inter; sizes 10/11/12/13/15/20; radius 8px cards, 999px pills |

Briefing/Theses pages are flat and typographic. No glows, no gradients except inside ChainRail chips (subtle).

---

## 8. Build order (each step: tsc clean + visual check before the next)

1. **Shell.** Routes + `AppNav` + move current page to `/orbit` verbatim + `/` redirect to `/briefing` (placeholder text ok). AC: `/orbit` looks pixel-identical to today's app; nav switches pages.
2. **Data.** §2.1–2.3. AC: `rankSignals` logs sane ordering for each of the 3 days; history final points match evidenceScore.
3. **Feed skeleton.** DayNav + SignalFeed + collapsed SignalCards with status/so-what/mini text chain. AC: 3 days navigable, cards ranked, #1 expanded (empty body).
4. **ChainRail.** AC: every seeded signal renders with zero chip overlap and legible labels at 800px width; draw-on runs once per expand.
5. **EntityDrawer** wired to all chips. AC: click NVDA chip in a rail → drawer shows holding content with exposure bar.
6. **ImpactSummary.** AC: numbers agree with the day's cards.
7. **Theses page.** AC: every thesis card shows both bars, trend, and a challenge block (or the explicit empty state).
8. **Map tab + deep link.** AC: "Open in Map →" lands focused on the right node.
9. **Polish.** Empty states, hover states, spacing audit, screenshot each page at 1440×900.

Work on a branch off `XYZ` (e.g. `briefing-v1`). Commit per step.

## 9. Out of scope for V1
Real data ingestion, auth, alerts/notes persistence, mobile layouts, backend, the Theater variant, any redesign of Orbit/map internals.
