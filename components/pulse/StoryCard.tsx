'use client'

// ─── Pulse ranked delta rail — typed story card (V2_SPEC.md §2.4) ─────────────
//
// One card per ranked signal, with a visual signature that differs by
// `StoryType` — this is the fix for "everything looks the same." Clicking the
// header expands the shared EvidenceDrilldown inline (never a drawer). Every
// card ends with an "IMPACT ON YOU" footer regardless of type.

import { useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { EngineGraph, Instrument, ThesisValidationSignal } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import type { RankedSignal, StoryType } from '@/lib/engine/ranking'
import { getEvidenceRange } from '@/lib/engine/ranking'
import { buildChorus } from '@/lib/engine/chorus'
import { themeConsensusHistory } from '@/lib/data/history'
import ChainRail from '@/components/briefing/ChainRail'
import EvidenceBar from '@/components/shared/EvidenceBar'
import EvidenceDrilldown from '@/components/shared/EvidenceDrilldown'

interface Props {
  ranked: RankedSignal
  storyType: StoryType
  graph: EngineGraph
  metrics: GraphMetrics
  isExpanded: boolean
  onToggle: () => void
  /** 'lead' = the hero story (bigger, signature always visible, portfolio
   *  challenge/confirm badge). 'list' = a compact "also moved" row — the
   *  signature and so-what only render once expanded, so the collapsed row
   *  reads as a single scannable line instead of a full card. Default 'list'. */
  variant?: 'lead' | 'list'
  portfolioFocusOn?: boolean
}

// Labels match the taxonomy as the user names it: chorus (concordant claims
// across managements), far link (a causal chain built from otherwise
// disconnected statements), contradiction (discordant claims), macro
// (central-bank/gov), and validates/weakens (an established thesis's
// evidence moving up or down this quarter — computed per-signal below since
// it depends on evidenceDelta's sign, not a fixed label).
const STORY_TYPE_META: Record<Exclude<StoryType, 'portfolio'>, { label: string; className: string }> = {
  macro:          { label: 'Macro',          className: 'story-badge-macro' },
  chorus:         { label: 'Chorus',         className: 'story-badge-chorus' },
  divergence:     { label: 'Contradiction',  className: 'story-badge-divergence' },
  far_connection: { label: 'Far link',       className: 'story-badge-far' },
}

function portfolioMeta(evidenceDelta: number): { label: string; className: string } {
  return evidenceDelta >= 0
    ? { label: 'Validates', className: 'story-badge-portfolio story-badge-validates' }
    : { label: 'Weakens', className: 'story-badge-portfolio story-badge-weakens' }
}

function leadThemeId(signal: ThesisValidationSignal): string | null {
  const step = signal.chain.find(c => c.type === 'theme')
  return step ? step.node : null
}

function lastChainNodeId(signal: ThesisValidationSignal): string {
  return signal.chain[signal.chain.length - 1].node
}

// signal.summary is a full hand-authored paragraph (unused elsewhere in
// Pulse — only Orbit's legacy TakeawayCard/SignalPanel read it). Its first
// sentence reads like real editorial copy instead of the mechanical
// "Validates/Challenges your X thesis — evidence Y% -> Z%" template, so the
// Lead card uses it as its compact one-line summary; the full mechanical
// so-what and full paragraph still exist for the "also moved" rows and the
// expanded detail, where the extra precision earns its space.
function firstSentence(text: string): string {
  const idx = text.indexOf('. ')
  return idx === -1 ? text : text.slice(0, idx + 1)
}

// No `.slice(...) + '…'` here — affectedHoldings is capped to a small count
// by construction in seed.ts (never more than 4), so this is a list-length
// cap, not a text truncation; the sentence itself is never cut.
function buildSoWhat(signal: ThesisValidationSignal, graph: EngineGraph): string {
  const { prev, current } = getEvidenceRange(signal.thesisId)
  const prevPct = Math.round(prev * 100)
  const curPct = Math.round(current * 100)
  const delta = curPct - prevPct
  const deltaStr = delta >= 0 ? `+${delta}pts` : `${delta}pts`

  const holdingParts = signal.affectedHoldings.map(ah => {
    const dir = ah.direction === 'up' ? '↑' : ah.direction === 'down' ? '↓' : '→'
    return `${ah.ticker} ${dir}`
  }).join('  ')

  const statusVerb = signal.status === 'validated' ? 'Validates' : signal.status === 'challenged' ? 'Challenges' : 'Touches'

  const thesisEntity = graph.nodes.get(signal.thesisId)
  const thesisLabel = thesisEntity?.type === 'thesis' ? thesisEntity.title : signal.thesisId.replace('TH_', '').toLowerCase()

  return `${statusVerb} your ${thesisLabel} thesis — evidence ${prevPct}% → ${curPct}% (${deltaStr}). ${holdingParts}`
}

// ─── Per-type visual signatures ───────────────────────────────────────────────

function MacroSignature({ signal, graph }: { signal: ThesisValidationSignal; graph: EngineGraph }) {
  const themeId = leadThemeId(signal)
  const history = themeId ? themeConsensusHistory[themeId] : undefined
  const themeEntity = themeId ? graph.nodes.get(themeId) : undefined
  const themeLabel = themeEntity?.type === 'theme' ? themeEntity.label : themeId ?? 'Macro'

  const sectors = [...new Set(
    signal.affectedHoldings
      .map(ah => graph.nodes.get(ah.id))
      .filter((e): e is Instrument => e?.type === 'holding')
      .map(e => e.sector),
  )]

  if (!history || history.length < 2) {
    return (
      <div className="story-signature story-signature-macro">
        <span className="story-macro-theme">{themeLabel}</span>
      </div>
    )
  }

  const prev = history[history.length - 2].value
  const current = history[history.length - 1].value
  const lo = Math.min(prev, current, 0)
  const hi = Math.max(prev, current, 1)
  const range = hi - lo || 1
  const prevPct = ((prev - lo) / range) * 100
  const curPct = ((current - lo) / range) * 100
  const rising = current >= prev

  return (
    <div className="story-signature story-signature-macro">
      <div className="story-macro-theme">{themeLabel}</div>
      <div className="story-macro-tape">
        <div className="story-macro-tape-track">
          <div className="story-macro-tape-prev-marker" style={{ left: `${prevPct}%` }} />
          <div
            className={`story-macro-tape-fill ${rising ? 'up' : 'down'}`}
            style={{ left: `${Math.min(prevPct, curPct)}%`, width: `${Math.max(1, Math.abs(curPct - prevPct))}%` }}
          />
          <div className="story-macro-tape-current-marker" style={{ left: `${curPct}%` }} />
        </div>
        <span className={`story-macro-tape-delta ${rising ? 'up' : 'down'}`}>
          {prev >= 0 ? '+' : ''}{prev} → {current >= 0 ? '+' : ''}{current}
        </span>
      </div>
      {sectors.length > 0 && (
        <div className="story-macro-transmission">
          <span className="story-macro-transmission-arrow">transmits to</span>
          {sectors.map(s => <span key={s} className="story-macro-sector-chip">{s}</span>)}
        </div>
      )}
    </div>
  )
}

function ChorusSignature({ signal, graph }: { signal: ThesisValidationSignal; graph: EngineGraph }) {
  const themeId = leadThemeId(signal)
  const chorus = themeId ? buildChorus(themeId, graph) : []
  const visible = chorus.slice(0, 4)
  const extra = chorus.length - visible.length
  const supports = chorus.filter(c => c.stance === 'supports').length
  const refutes = chorus.filter(c => c.stance === 'refutes').length

  return (
    <div className="story-signature story-signature-chorus">
      <div className="story-chorus-avatars">
        {visible.map((c, i) => (
          <span
            key={c.voice.id}
            className="story-chorus-avatar"
            style={{ background: c.voice.avatarColor + '33', color: c.voice.avatarColor, zIndex: visible.length - i }}
            title={`${c.voice.speaker}, ${c.voice.company}`}
          >
            {c.voice.avatarInitials}
          </span>
        ))}
        {extra > 0 && <span className="story-chorus-avatar story-chorus-avatar-more">+{extra}</span>}
      </div>
      <div className="story-chorus-summary">
        <span className="story-chorus-count">{chorus.length} voices</span>
        <span className="story-chorus-dot">·</span>
        <span className="story-chorus-converge">{supports} converge</span>
        {refutes > 0 && (
          <>
            <span className="story-chorus-dot">·</span>
            <span className="story-chorus-dissent">{refutes} dissent</span>
          </>
        )}
      </div>
    </div>
  )
}

function DivergenceSignature({ signal, graph }: { signal: ThesisValidationSignal; graph: EngineGraph }) {
  const themeId = leadThemeId(signal)
  const chorus = themeId ? buildChorus(themeId, graph) : []
  const supports = chorus.filter(c => c.stance === 'supports')
  const refutes = chorus.filter(c => c.stance === 'refutes')
  const total = supports.length + refutes.length || 1
  const supportsPct = (supports.length / total) * 100

  return (
    <div className="story-signature story-signature-divergence">
      <div className="story-divergence-columns">
        <div className="story-divergence-col story-divergence-supports">
          <div className="story-divergence-col-label">Supports ({supports.length})</div>
          {supports.map(c => (
            <div key={c.voice.id} className="story-divergence-voice">
              {c.voice.speaker} <span className="story-divergence-co">· {c.voice.company}</span>
            </div>
          ))}
        </div>
        <div className="story-divergence-col story-divergence-refutes">
          <div className="story-divergence-col-label">Refutes ({refutes.length})</div>
          {refutes.map(c => (
            <div key={c.voice.id} className="story-divergence-voice">
              {c.voice.speaker} <span className="story-divergence-co">· {c.voice.company}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="story-divergence-balance-track">
        <div className="story-divergence-balance-fill" style={{ width: `${supportsPct}%` }} />
      </div>
    </div>
  )
}

function FarConnectionSignature({
  signal, graph, onChipClick,
}: { signal: ThesisValidationSignal; graph: EngineGraph; onChipClick: (nodeId: string) => void }) {
  return (
    <div className="story-signature story-signature-far">
      <ChainRail signal={signal} graph={graph} onChipClick={onChipClick} />
    </div>
  )
}

function PortfolioSignature({ signal }: { signal: ThesisValidationSignal }) {
  const { prev, current } = getEvidenceRange(signal.thesisId)
  return (
    <div className="story-signature story-signature-portfolio">
      <EvidenceBar title="Thesis evidence" current={current} prev={prev} />
    </div>
  )
}

// ─── Card ──────────────────────────────────────────────────────────────────

function ImpactChips({ signal }: { signal: ThesisValidationSignal }) {
  if (signal.affectedHoldings.length === 0) return null
  return (
    <div className="impact-holding-chips">
      {signal.affectedHoldings.map(ah => (
        <span key={ah.id} className={`impact-holding-chip ${ah.direction}`}>
          {ah.ticker} {ah.direction === 'up' ? '↑' : ah.direction === 'down' ? '↓' : '→'}
        </span>
      ))}
    </div>
  )
}

export default function StoryCard({
  ranked, storyType, graph, metrics, isExpanded, onToggle, variant = 'list', portfolioFocusOn = false,
}: Props) {
  const { signal, score } = ranked
  const router = useRouter()
  const meta = storyType === 'portfolio' ? portfolioMeta(score.evidenceDelta) : STORY_TYPE_META[storyType]
  const soWhat = useMemo(() => buildSoWhat(signal, graph), [signal, graph])
  const lastNodeId = lastChainNodeId(signal)
  const isLead = variant === 'lead'

  // Scoped to the whole thesis (buildChorus hops through all of its connected
  // themes), matching EvidenceDrilldown's own computation below — scoping this
  // to just the chain's first theme would miss voices attached to a sibling
  // theme of the same thesis (e.g. Powell's refute lands on T_NUCLEAR, not
  // T_RATES, for the Higher-for-Longer signal under the Energy thesis).
  const chorus = useMemo(() => buildChorus(signal.thesisId, graph), [signal.thesisId, graph])
  const chorusVisible = chorus.slice(0, 3)
  const chorusExtra = chorus.length - chorusVisible.length
  const chorusSupports = chorus.filter(c => c.stance === 'supports').length
  const chorusRefutes = chorus.filter(c => c.stance === 'refutes').length

  // ChainRail's onChipClick previously opened a side-panel (EntityDrawer) in
  // V1 Briefing. Pulse bans side drawers entirely (§2.1/§2.4), so chip clicks
  // here navigate to the Map instead — reusing the same "Open in Map" wire
  // rather than introducing a new drawer surface.
  const handleChipClick = (nodeId: string) => router.push(`/map?focus=${nodeId}`)

  const detail = isExpanded && (
    <div className="story-card-drilldown">
      <div className="story-card-signature-wrap">
        {storyType === 'macro' && <MacroSignature signal={signal} graph={graph} />}
        {storyType === 'chorus' && <ChorusSignature signal={signal} graph={graph} />}
        {storyType === 'divergence' && <DivergenceSignature signal={signal} graph={graph} />}
        {storyType === 'far_connection' && (
          <FarConnectionSignature signal={signal} graph={graph} onChipClick={handleChipClick} />
        )}
        {storyType === 'portfolio' && <PortfolioSignature signal={signal} />}
      </div>
      <EvidenceDrilldown entityId={signal.thesisId} graph={graph} metrics={metrics} />
      <div className="story-card-links">
        <Link href={`/map?focus=${lastNodeId}`} className="story-card-link">Open in Map →</Link>
        <Link href={`/threads/${lastNodeId}`} className="story-card-link">Open in Threads →</Link>
      </div>
    </div>
  )

  if (isLead) {
    return (
      <div className={`story-card story-card-lead${isExpanded ? ' expanded' : ''}`}>
        <button type="button" className="lead-header" onClick={onToggle} aria-expanded={isExpanded}>
          <div className="lead-eyebrow-row">
            <span className="lead-eyebrow">The lead</span>
            {portfolioFocusOn && signal.status !== 'neutral' && (
              <span className={`lead-portfolio-badge ${signal.status}`}>
                {signal.status === 'validated' ? 'Confirms your thesis' : 'Challenges your thesis'}
              </span>
            )}
          </div>
          <div className="lead-headline">{signal.headline}</div>
          <p className="lead-summary">{firstSentence(signal.summary)}</p>
          <div className="lead-meta-row">
            <div className="lead-chorus-inline">
              {chorus.length > 0 && (
                <>
                  <div className="lead-chorus-avatars">
                    {chorusVisible.map((c, i) => (
                      <span
                        key={c.voice.id}
                        className="lead-chorus-avatar"
                        style={{ background: c.voice.avatarColor + '33', color: c.voice.avatarColor, zIndex: chorusVisible.length - i }}
                        title={`${c.voice.speaker}, ${c.voice.company}`}
                      >
                        {c.voice.avatarInitials}
                      </span>
                    ))}
                    {chorusExtra > 0 && <span className="lead-chorus-avatar lead-chorus-avatar-more">+{chorusExtra}</span>}
                  </div>
                  <span className="lead-chorus-text">
                    {chorus.length} voice{chorus.length === 1 ? '' : 's'} · {chorusSupports} converge{chorusRefutes > 0 ? `, ${chorusRefutes} dissent${chorusRefutes === 1 ? '' : 's'}` : ''}
                  </span>
                </>
              )}
            </div>
            <ImpactChips signal={signal} />
          </div>
        </button>
        {detail}
      </div>
    )
  }

  return (
    <div className={`story-card story-card-list${isExpanded ? ' expanded' : ''}`}>
      <button type="button" className="story-list-row" onClick={onToggle} aria-expanded={isExpanded}>
        <span className={`story-type-badge ${meta.className}`}>{meta.label}</span>
        <span className="story-list-headline">{signal.headline}</span>
        <ImpactChips signal={signal} />
      </button>
      {isExpanded && <div className="signal-sowhat story-list-sowhat"><strong>So what:</strong> {soWhat}</div>}
      {detail}
    </div>
  )
}
