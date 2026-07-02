'use client'

import { useMemo } from 'react'
import { useMapStore } from '@/lib/store'
import { buildGraph, getConnectedSubgraph, getNeighbors } from '@/lib/engine/graph'
import { X, TrendingUp, TrendingDown, Minus, ChevronRight } from 'lucide-react'
import type { Voice, Theme, Thesis, Instrument, EngineGraph } from '@/lib/engine/types'
import type { NeighborInfo } from '@/lib/engine/graph'
import type { GraphMetrics } from '@/lib/engine/metrics'

const typeColors: Record<string, string> = {
  voice:   '#fb923c',
  theme:   '#60a5fa',
  thesis:  '#a78bfa',
  holding: '#f59e0b',
}

const typeLabels: Record<string, string> = {
  voice:   'VOICE',
  theme:   'THEME',
  thesis:  'THESIS',
  holding: 'HOLDING',
}

const axisColors: Record<string, string> = {
  valuechain: '#34d399',
  semantic:   '#818cf8',
  geographic: '#f472b6',
  sector:     '#fbbf24',
  macro:      '#60a5fa',
}

function DirectionIcon({ direction }: { direction: string }) {
  if (direction === 'bullish') return <TrendingUp size={14} className="dir-bullish" />
  if (direction === 'bearish') return <TrendingDown size={14} className="dir-bearish" />
  return <Minus size={14} className="dir-neutral" />
}

function NeighborRow({ n, onNavigate }: { n: NeighborInfo; onNavigate: (id: string) => void }) {
  const color = typeColors[n.entity.type] ?? '#999'
  const sign = n.edge.sign
  return (
    <div className="neighbor-row" onClick={() => onNavigate(n.entity.id)} style={{ cursor: 'pointer' }}>
      <div className="neighbor-top">
        <span className="neighbor-type" style={{ color }}>{typeLabels[n.entity.type]}</span>
        <span className="neighbor-label" style={{ color }}>
          {n.entity.type === 'holding' ? (n.entity as Instrument).ticker
           : n.entity.type === 'voice'  ? (n.entity as Voice).speaker
           : n.entity.type === 'thesis' ? (n.entity as Thesis).title
           : (n.entity as Theme).label}
        </span>
        <span
          className="neighbor-axis"
          style={{ backgroundColor: axisColors[n.edge.axis] + '22', color: axisColors[n.edge.axis] }}
        >
          {n.edge.axis}
        </span>
        <span className={`neighbor-sign ${sign}`}>
          {sign === 'positive' ? '↑' : sign === 'negative' ? '↓' : '—'}
        </span>
        <div className="neighbor-strength-bar">
          <div className="strength-fill" style={{ width: `${n.edge.strength * 100}%`, backgroundColor: color }} />
        </div>
      </div>
      <div className="neighbor-mechanism">{n.edge.mechanismText}</div>
    </div>
  )
}

export default function SoWhatPanel() {
  const { panelOpen, selectedEntity, selectedNeighbors, selectNode, setPanelOpen, setHighlightedNodes, activeAxis, focusNode, graphMetrics } = useMapStore()
  const eg = useMemo(() => buildGraph(), [])

  const handleNavigate = (nodeId: string) => {
    const entity = eg.nodes.get(nodeId)
    if (!entity) return
    const axis = activeAxis === 'all' ? 'all' : activeAxis as any
    const connected = getConnectedSubgraph(eg, nodeId, axis, 3)
    const neighbors = getNeighbors(eg, nodeId)
    setHighlightedNodes(connected)
    selectNode(nodeId, entity, neighbors)
    focusNode(nodeId)
  }

  if (!panelOpen || !selectedEntity) return null

  const color = typeColors[selectedEntity.type] ?? '#999'
  const entity = selectedEntity

  return (
    <div className="sowhat-panel">
      <div className="panel-header">
        <div className="panel-header-left">
          <span className="panel-type-badge" style={{ backgroundColor: color + '22', color }}>
            {typeLabels[selectedEntity.type]}
          </span>
          <span className="panel-title">
            {entity.type === 'holding'
              ? `${(entity as Instrument).name} (${(entity as Instrument).ticker})`
              : entity.type === 'voice'
              ? `${(entity as Voice).speaker} · ${(entity as Voice).company}`
              : entity.type === 'thesis'
              ? (entity as Thesis).title
              : (entity as Theme).label}
          </span>
        </div>
        <button className="panel-close" onClick={() => { selectNode(null, null, []); setPanelOpen(false) }}>
          <X size={16} />
        </button>
      </div>

      {/* ── entity-specific content ── */}
      {entity.type === 'voice'   && <VoiceContent v={entity as Voice} />}
      {entity.type === 'theme'   && <ThemeContent t={entity as Theme} metrics={graphMetrics} />}
      {entity.type === 'thesis'  && <ThesisContent th={entity as Thesis} neighbors={selectedNeighbors} eg={eg} metrics={graphMetrics} />}
      {entity.type === 'holding' && <HoldingContent h={entity as Instrument} neighbors={selectedNeighbors} eg={eg} metrics={graphMetrics} />}

      {/* ── connections ── */}
      {selectedNeighbors.length > 0 && (
        <div className="panel-section">
          <div className="panel-section-title">
            <ChevronRight size={12} />
            Connections ({selectedNeighbors.length})
          </div>
          <div className="neighbors-list">
            {selectedNeighbors.map((n) => (
              <NeighborRow key={n.edge.id} n={n} onNavigate={handleNavigate} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function VoiceContent({ v }: { v: Voice }) {
  return (
    <div className="panel-body">
      <div className="voice-meta">
        <span className="voice-avatar" style={{ backgroundColor: v.avatarColor + '33', color: v.avatarColor }}>
          {v.avatarInitials}
        </span>
        <div>
          <div className="voice-name">{v.speaker}</div>
          <div className="voice-role">{v.role} · {v.company}</div>
          <div className="voice-source">{v.sourceType.replace('_', ' ')} · {v.ts}</div>
        </div>
        <DirectionIcon direction={v.direction} />
      </div>
      <blockquote className="voice-quote">&ldquo;{v.quote}&rdquo;</blockquote>
      <div className="panel-section-title" style={{ marginTop: 12 }}>Key Claims</div>
      <ul className="claims-list">
        {v.claims.map((c, i) => <li key={i}>{c}</li>)}
      </ul>
      <div className="simulated-badge">SIMULATED VOICE — illustrative only</div>
    </div>
  )
}

const LIFECYCLE_META: Record<string, { label: string; color: string; desc: string }> = {
  forming:     { label: 'Forming',     color: '#60a5fa', desc: 'Emerging signal — not yet consensus' },
  building:    { label: 'Building',    color: '#34d399', desc: 'Gaining traction across multiple sources' },
  established: { label: 'Established', color: '#fbbf24', desc: 'Consensus macro narrative' },
  fading:      { label: 'Fading',      color: '#94a3b8', desc: 'Losing relevance — monitor for exit' },
}

export function ThemeContent({ t, metrics }: { t: Theme; metrics: GraphMetrics | null }) {
  const meta = LIFECYCLE_META[t.status] ?? LIFECYCLE_META.established
  const pw    = metrics?.portfolioWeight.get(t.id) ?? 0
  const pwMax = metrics?.portfolioWeightMax ?? 1
  const pwPct = Math.round(Math.min(pw / pwMax, 1) * 100)
  const pwColor = pwPct > 60 ? '#34d399' : pwPct > 30 ? '#fbbf24' : '#94a3b8'

  return (
    <div className="panel-body">
      <div className="theme-lifecycle-row">
        {Object.entries(LIFECYCLE_META).map(([key, m]) => (
          <div key={key} className={`lifecycle-step ${t.status === key ? 'active' : ''}`}
            style={t.status === key ? { borderColor: m.color, color: m.color, background: m.color + '18' } : {}}>
            {m.label}
          </div>
        ))}
      </div>
      <p className="entity-description" style={{ marginTop: 10 }}>{meta.desc}</p>
      <p className="entity-description" style={{ marginTop: 8, color: 'var(--text-secondary)' }}>{t.description}</p>

      {/* ThemeMetricSnapshot + portfolioWeight grid */}
      <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        {[
          { label: 'Consensus shift',    value: (t.consensusShift >= 0 ? '+' : '') + t.consensusShift, color: t.consensusShift >= 0 ? '#34d399' : '#f87171' },
          { label: 'Breadth (industries)', value: String(t.breadthIndustries),  color: 'var(--text-primary)' },
          { label: 'Conflict score',     value: `${t.conflictScore}/100`,        color: t.conflictScore > 50 ? '#f87171' : t.conflictScore > 25 ? '#fbbf24' : '#34d399' },
          { label: 'Companies',          value: String(t.companyCount),          color: 'var(--text-primary)' },
        ].map(m => (
          <div key={m.label} style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 6, padding: '7px 10px' }}>
            <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{m.label}</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: m.color, fontVariantNumeric: 'tabular-nums' }}>{m.value}</div>
          </div>
        ))}
      </div>

      {/* Portfolio weight — how much of your book touches this theme */}
      {metrics && (
        <div style={{ marginTop: 10, background: 'rgba(255,255,255,0.03)', borderRadius: 6, padding: '8px 10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
            <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Portfolio weight</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: pwColor }}>{pw.toFixed(2)}×</span>
          </div>
          <div style={{ height: 3, background: 'rgba(255,255,255,0.08)', borderRadius: 2 }}>
            <div style={{ height: '100%', width: `${pwPct}%`, background: pwColor, borderRadius: 2, transition: 'width 0.4s' }} />
          </div>
          <div style={{ marginTop: 4, fontSize: 9, color: 'var(--text-muted)' }}>
            Σ holding conviction × edge strength — {pwPct}% of max
          </div>
        </div>
      )}

      <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text-muted)' }}>
        Q{t.fiscalQuarter} {t.fiscalYear} · formed {t.formedOn}
      </div>
    </div>
  )
}

function ConvictionBar({ value, label = 'CONVICTION' }: { value: number; label?: string }) {
  const pct = Math.round(value * 100)
  const color = value >= 0.75 ? '#34d399' : value >= 0.55 ? '#fbbf24' : '#f87171'
  return (
    <div className="conviction-row">
      <span className="conviction-label">{label}</span>
      <div className="conviction-track">
        <div className="conviction-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="conviction-value" style={{ color }}>{pct}%</span>
    </div>
  )
}

const STATUS_META: Record<string, { label: string; color: string; desc: string }> = {
  validated:  { label: 'Validated',  color: '#34d399', desc: 'Theme evidence supports this thesis this quarter' },
  challenged: { label: 'Challenged', color: '#f87171', desc: 'Contradicting evidence emerged this quarter' },
  neutral:    { label: 'Neutral',    color: '#94a3b8', desc: 'Insufficient signal to validate or challenge' },
}

export function ThesisContent({ th, neighbors, eg, metrics }: { th: Thesis; neighbors: NeighborInfo[]; eg: EngineGraph; metrics: GraphMetrics | null }) {
  const portfolioHoldings = neighbors.filter(n => n.entity.type === 'holding')
  const sm = STATUS_META[th.status] ?? STATUS_META.neutral
  const evidenceScore = metrics?.evidenceScore.get(th.id)
  const evPct = evidenceScore != null ? Math.round(evidenceScore * 100) : null
  const evColor = evPct != null ? (evPct >= 60 ? '#34d399' : evPct >= 30 ? '#fbbf24' : '#f87171') : '#94a3b8'

  // 2-hop traversal: thesis → themes → voices, grouped by direction
  const connectedThemeIds = neighbors.filter(n => n.entity.type === 'theme').map(n => n.entity.id)
  const validating: Voice[] = []
  const challenging: Voice[] = []
  const seen = new Set<string>()
  for (const themeId of connectedThemeIds) {
    for (const tn of getNeighbors(eg, themeId)) {
      if (tn.entity.type !== 'voice' || seen.has(tn.entity.id)) continue
      seen.add(tn.entity.id)
      const v = tn.entity as Voice
      if (v.direction === 'bullish') validating.push(v)
      else if (v.direction === 'bearish') challenging.push(v)
    }
  }

  return (
    <div className="panel-body">
      {/* Status badge + direction */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 4,
          background: sm.color + '18', color: sm.color, border: `1px solid ${sm.color}44` }}>
          {sm.label.toUpperCase()} · Q{th.fiscalQuarter} {th.fiscalYear}
        </span>
        <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 4,
          background: th.direction === 'long' ? '#34d39918' : '#f8717118',
          color: th.direction === 'long' ? '#34d399' : '#f87171',
          border: `1px solid ${th.direction === 'long' ? '#34d39944' : '#f8717144'}` }}>
          {th.direction.toUpperCase()}
        </span>
      </div>
      <ConvictionBar value={th.conviction} label="CONVICTION" />
      {evPct != null && (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Evidence score Q{th.fiscalQuarter} {th.fiscalYear}</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: evColor }}>{evPct}%</span>
          </div>
          <div style={{ height: 3, background: 'rgba(255,255,255,0.08)', borderRadius: 2 }}>
            <div style={{ height: '100%', width: `${evPct}%`, background: evColor, borderRadius: 2 }} />
          </div>
        </div>
      )}
      <p className="entity-description" style={{ marginTop: 14, fontStyle: 'italic', color: 'var(--text-muted)', fontSize: 10 }}>{sm.desc}</p>
      <p className="entity-description" style={{ marginTop: 8 }}>{th.description}</p>

      {(validating.length > 0 || challenging.length > 0) && (
        <div className="belief-signals">
          {validating.length > 0 && (
            <div className="belief-signal-group">
              <div className="belief-signal-label validating">↑ Validating voices</div>
              {validating.map(v => (
                <div key={v.id} className="belief-voice-row">
                  <span className="voice-avatar-sm" style={{ background: v.avatarColor + '28', color: v.avatarColor }}>{v.avatarInitials}</span>
                  <div>
                    <div className="belief-voice-name">{v.speaker}</div>
                    <div className="belief-voice-co">{v.company} · Q{v.fiscalQuarter} {v.fiscalYear}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {challenging.length > 0 && (
            <div className="belief-signal-group">
              <div className="belief-signal-label challenging">↓ Challenging voices</div>
              {challenging.map(v => (
                <div key={v.id} className="belief-voice-row">
                  <span className="voice-avatar-sm" style={{ background: v.avatarColor + '28', color: v.avatarColor }}>{v.avatarInitials}</span>
                  <div>
                    <div className="belief-voice-name">{v.speaker}</div>
                    <div className="belief-voice-co">{v.company} · Q{v.fiscalQuarter} {v.fiscalYear}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {portfolioHoldings.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="panel-section-title" style={{ marginBottom: 8 }}>Portfolio exposure ({portfolioHoldings.length})</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {portfolioHoldings.map(n => (
              <span key={n.entity.id} className="belief-holding-chip"
                style={{ borderColor: (n.edge.sign === 'positive' ? '#34d399' : '#f87171') + '60',
                         color: n.edge.sign === 'positive' ? '#34d399' : '#f87171' }}>
                {(n.entity as Instrument).ticker}
                <span style={{ opacity: 0.6, marginLeft: 3 }}>{n.edge.sign === 'positive' ? '↑' : '↓'}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function HoldingContent({ h, neighbors: _n, eg: _eg, metrics }: { h: Instrument; neighbors: NeighborInfo[]; eg: EngineGraph; metrics: GraphMetrics | null }) {
  const mcStr = h.marketCap
    ? h.marketCap >= 1000 ? `$${(h.marketCap / 1000).toFixed(1)}T` : `$${h.marketCap}B`
    : null

  const exposure    = metrics?.thematicExposure.get(h.id) ?? 0
  const expPct      = Math.round(exposure * 100)
  const expColor    = expPct >= 65 ? '#34d399' : expPct >= 35 ? '#fbbf24' : '#f87171'

  // top correlated holdings by Jaccard similarity
  const affinityMap = metrics?.holdingAffinity.get(h.id)
  const correlated  = affinityMap
    ? [...affinityMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
    : []

  return (
    <div className="panel-body">
      <div className="holding-meta">
        <span className="holding-sector">{h.sector}</span>
        <span className="holding-geo">{h.geography}</span>
        <span className="holding-type">{h.instrumentType}</span>
        {mcStr && <span className="holding-mktcap">{mcStr} mkt cap</span>}
      </div>
      <ConvictionBar value={h.impact} label="CONVICTION" />

      {/* Thematic exposure — fraction of connected themes pointing up */}
      <div style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Thematic exposure</span>
          <span style={{ fontSize: 11, fontWeight: 700, color: expColor }}>{expPct}% bullish</span>
        </div>
        <div style={{ height: 3, background: 'rgba(255,255,255,0.08)', borderRadius: 2 }}>
          <div style={{ height: '100%', width: `${expPct}%`, background: expColor, borderRadius: 2, transition: 'width 0.4s' }} />
        </div>
        <div style={{ marginTop: 3, fontSize: 9, color: 'var(--text-muted)' }}>
          % of connected themes: consensusShift &gt; 0 &amp; conflictScore &lt; 50
        </div>
      </div>

      {/* Correlated holdings by Jaccard theme-overlap */}
      {correlated.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="panel-section-title" style={{ marginBottom: 6 }}>Moves with (thematic overlap)</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {correlated.map(([id, sim]) => (
              <span key={id} style={{
                fontSize: 10, padding: '2px 7px', borderRadius: 4,
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.10)',
                color: 'var(--text-secondary)',
              }}>
                {id} <span style={{ color: 'var(--text-muted)' }}>{Math.round(sim * 100)}%</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {h.geoExposure && h.geoExposure.length > 1 && (
        <div style={{ marginTop: 12 }}>
          <div className="panel-section-title" style={{ marginBottom: 6 }}>Geographic exposure</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {h.geoExposure.map(g => (
              <span key={g} className="geo-exposure-chip">{g}</span>
            ))}
          </div>
        </div>
      )}
      {h.thesis && (
        <p className="entity-description" style={{ marginTop: 14 }}>{h.thesis}</p>
      )}
    </div>
  )
}
