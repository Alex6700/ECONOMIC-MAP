// ─── The Evidence Layer (V2_SPEC.md §1.1) ─────────────────────────────────────
//
// The single drill-down primitive every instrument (Pulse, Beliefs, Threads)
// reuses. This module is the data shape; `components/shared/EvidenceDrilldown`
// is the one rendering component built on top of it.

import type { EngineGraph, Theme, Thesis, Instrument } from './types'
import type { GraphMetrics } from './metrics'
import type { QuarterPoint } from '@/lib/data/history'
import { themeConsensusHistory, thesisEvidenceHistory } from '@/lib/data/history'
import { synthesisText } from '@/lib/data/synthesis'
import { buildChorus } from './chorus'

export interface EvidenceBundle {
  entityId: string
  entityType: 'theme' | 'thesis' | 'holding'
  headline: string // "AI capex cycle is heating up"
  chartSeries: QuarterPoint[] // reuse history.ts shape — the chart IS the evidence summary
  voices: Array<{
    voiceId: string
    stance: 'supports' | 'refutes' | 'qualifies'
    quoteExcerpt: string // <=140 chars, truncated with full text on hover title
  }>
  synthesis: string // 2-3 sentences, hand-authored, "how to read these together"
  convergenceCount: number // distinct companies among voices
  dissentCount: number // voices with stance = 'refutes'
}

// Truncates at the last full word boundary within `max` chars — never
// mid-word — per the zero-truncation rule's tooltip exception (2.5): the
// excerpt is a secondary label, full text is always available via the
// component's native `title` attribute on hover.
function truncateExcerpt(quote: string, max = 140): string {
  if (quote.length <= max) return quote
  const slice = quote.slice(0, max)
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace > 20 ? slice.slice(0, lastSpace) : slice
  return cut.trimEnd() + '…'
}

function headlineFor(entity: Theme | Thesis | Instrument): string {
  if (entity.type === 'theme') return entity.label
  if (entity.type === 'thesis') return entity.title
  return `${entity.name} (${entity.ticker})`
}

export function buildEvidenceBundle(
  entityId: string,
  graph: EngineGraph,
  _metrics: GraphMetrics,
): EvidenceBundle {
  const entity = graph.nodes.get(entityId)
  if (!entity || entity.type === 'voice') {
    throw new Error(`buildEvidenceBundle: "${entityId}" is not a theme, thesis, or holding`)
  }

  const entityType = entity.type as 'theme' | 'thesis' | 'holding'

  // history.ts only carries series for themes and theses; holdings have no
  // dedicated evidence-history table in this dataset, so they get an empty
  // chartSeries (the chorus + synthesis still carry the evidence for them).
  const chartSeries: QuarterPoint[] =
    entityType === 'theme'
      ? (themeConsensusHistory[entityId] ?? [])
      : entityType === 'thesis'
        ? (thesisEvidenceHistory[entityId] ?? [])
        : []

  const chorus = buildChorus(entityId, graph)
  const voices = chorus.map(c => ({
    voiceId: c.voice.id,
    stance: c.stance,
    quoteExcerpt: truncateExcerpt(c.voice.quote),
  }))

  const distinctCompanies = new Set(chorus.map(c => c.voice.company))
  const dissentCount = chorus.filter(c => c.stance === 'refutes').length

  return {
    entityId,
    entityType,
    headline: headlineFor(entity as Theme | Thesis | Instrument),
    chartSeries,
    voices,
    synthesis: synthesisText[entityId] ?? '',
    convergenceCount: distinctCompanies.size,
    dissentCount,
  }
}
