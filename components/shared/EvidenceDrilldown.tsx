'use client'

// ─── EvidenceDrilldown (V2_SPEC.md §1.1) ──────────────────────────────────────
//
// The one rendering component built on top of the Evidence Layer
// (lib/engine/evidence.ts + lib/engine/chorus.ts). Renders INLINE — an
// accordion expand under whatever card/node calls it, never a side panel:
// chart → synthesis paragraph → scrollable chorus voice list, each voice row
// expanding inline (second-level accordion, still no drawer) to its full
// quote. Not wired into any page yet — Pulse (Phase 1), Beliefs (Phase 2),
// and Threads (Phase 4) all import this same component.

import { useMemo, useState } from 'react'
import type { EngineGraph } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { buildEvidenceBundle } from '@/lib/engine/evidence'
import { buildChorus, type ChorusEntry } from '@/lib/engine/chorus'
import EvidenceTrend from '@/components/theses/EvidenceTrend'

interface Props {
  entityId: string
  graph: EngineGraph
  metrics: GraphMetrics
  /** Cap on how many voice rows show before the "+N more voices" affordance. Default 4 per spec §1.3. */
  visibleVoiceCount?: number
}

const STANCE_META: Record<ChorusEntry['stance'], { label: string; color: string }> = {
  supports:  { label: 'Supports',  color: 'var(--accent-green)' },
  refutes:   { label: 'Refutes',   color: '#f87171' },
  qualifies: { label: 'Qualifies', color: 'var(--accent-gold)' },
}

export default function EvidenceDrilldown({ entityId, graph, metrics, visibleVoiceCount = 4 }: Props) {
  const bundle = useMemo(() => buildEvidenceBundle(entityId, graph, metrics), [entityId, graph, metrics])
  const chorus = useMemo(() => buildChorus(entityId, graph), [entityId, graph])
  const excerptByVoiceId = useMemo(
    () => new Map(bundle.voices.map(v => [v.voiceId, v.quoteExcerpt])),
    [bundle.voices],
  )

  const [expandedVoiceId, setExpandedVoiceId] = useState<string | null>(null)
  const [showAllVoices, setShowAllVoices] = useState(false)

  const visibleChorus = showAllVoices ? chorus : chorus.slice(0, visibleVoiceCount)
  const hiddenCount = chorus.length - visibleChorus.length
  const supportsCount = chorus.filter(c => c.stance === 'supports').length

  if (chorus.length === 0 && !bundle.synthesis && bundle.chartSeries.length === 0) {
    return (
      <div className="evidence-drilldown">
        <div className="ed-empty">No evidence layer available for this entity yet.</div>
      </div>
    )
  }

  return (
    <div className="evidence-drilldown">
      {bundle.chartSeries.length >= 2 && (
        <div className="ed-chart-row">
          <EvidenceTrend history={bundle.chartSeries} width={260} height={54} />
        </div>
      )}

      {bundle.synthesis && <p className="ed-synthesis">{bundle.synthesis}</p>}

      {chorus.length > 0 && (
        <div className="ed-chorus">
          <div className="ed-chorus-summary">
            <span>{chorus.length} voice{chorus.length === 1 ? '' : 's'}</span>
            <span className="ed-chorus-dot">·</span>
            <span className="ed-chorus-converge">{supportsCount} converge</span>
            <span className="ed-chorus-dot">·</span>
            <span className="ed-chorus-dissent">{bundle.dissentCount} dissent</span>
            {bundle.convergenceCount > 0 && (
              <span className="ed-chorus-companies">({bundle.convergenceCount} companies)</span>
            )}
          </div>

          <div className="ed-chorus-list">
            {visibleChorus.map(entry => {
              const v = entry.voice
              const meta = STANCE_META[entry.stance]
              const isExpanded = expandedVoiceId === v.id
              const excerpt = excerptByVoiceId.get(v.id) ?? v.quote

              return (
                <div key={v.id} className="ed-voice-row">
                  <button
                    type="button"
                    className="ed-voice-row-head"
                    onClick={() => setExpandedVoiceId(isExpanded ? null : v.id)}
                    aria-expanded={isExpanded}
                    title={v.quote}
                  >
                    <span
                      className="ed-voice-avatar"
                      style={{ background: v.avatarColor + '33', color: v.avatarColor }}
                    >
                      {v.avatarInitials}
                    </span>
                    <span className="ed-voice-body">
                      <span className="ed-voice-name-row">
                        <span className="ed-voice-name">{v.speaker}</span>
                        <span className="ed-voice-co">{v.company}</span>
                      </span>
                      <span className="ed-voice-claim">{excerpt}</span>
                    </span>
                    <span className="ed-voice-stance" style={{ color: meta.color }}>
                      {meta.label}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="ed-voice-expanded">
                      <blockquote className="ed-voice-quote">&ldquo;{v.quote}&rdquo;</blockquote>
                      <div className="ed-voice-meta">
                        {v.role} · {v.sourceType.replace('_', ' ')} · {v.ts}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {hiddenCount > 0 && (
            <button type="button" className="ed-show-more" onClick={() => setShowAllVoices(true)}>
              +{hiddenCount} more voice{hiddenCount === 1 ? '' : 's'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
