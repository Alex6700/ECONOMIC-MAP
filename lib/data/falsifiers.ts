// ─── Falsifiers (V2_SPEC.md §3.2) ─────────────────────────────────────────────
//
// Hand-authored "what would prove this thesis wrong" bullets, one entry per
// thesis in lib/data/seed.ts's `theses` array. Rendered by ThesisCard with a
// live status check: does any theme in the thesis's `themeIds` currently show
// `consensusShift < 0`? If so, ThesisCard attaches a "watch: X is trending
// against you" badge referencing that theme's label — this table only holds
// the authored text, the live check lives in ThesisCard (it reads directly
// off `themes` in seed.ts, which changes quarter to quarter).

export const falsifiers: Record<string, string[]> = {
  TH_AI: [
    'Hyperscaler capex growth decelerates for two consecutive quarters as guidance shifts from "accelerating" to "digesting" — evidence this is a capacity pause, not early innings.',
    'GPU utilization rates fall meaningfully, revealing overbuilt compute capacity rather than genuine unmet demand.',
  ],
  TH_ENERGY: [
    'Nuclear and grid buildout timelines slip past 2030 with no offsetting demand pause — proof the "decades not years" framing still understates the delay.',
    'Rates stay elevated long enough that utility-scale capex gets cancelled outright rather than merely repriced at a higher discount rate.',
  ],
  TH_GEO: [
    'A durable Taiwan Strait or Hormuz de-escalation removes the risk premium without any structural resolution to the underlying great-power fragmentation.',
    'Global trade volumes re-normalize through existing routes faster than the "permanent rerouting" story implies, and the risk premium fades without a fracture.',
  ],
  TH_CHINA: [
    'The property wealth effect persists past 2028 with no policy tool proving capable of restoring aspirational consumer spending.',
    'Consumer confidence and youth unemployment keep deteriorating rather than stabilizing, signalling no structural floor has been found yet.',
  ],
  TH_COMMODITY: [
    'A wave of new mine supply comes online faster than the historical 16-year discovery-to-production lag would predict, closing the deficit sooner than modeled.',
    'AI, EV, and grid-driven demand growth decelerates enough that consensus copper and critical-mineral models no longer need to play catch-up.',
  ],
}
