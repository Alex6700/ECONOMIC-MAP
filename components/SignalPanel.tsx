'use client'

import { useEffect, useMemo, useState } from 'react'
import { thesisValidationSignals, theses } from '@/lib/data/seed'
import { useMapStore } from '@/lib/store'
import { buildGraph, getConnectedSubgraph, getNeighbors } from '@/lib/engine/graph'
import { ChevronLeft, ChevronRight, Zap } from 'lucide-react'

const typeColors: Record<string, string> = {
  voice:   '#fb923c',
  theme:   '#60a5fa',
  holding: '#f59e0b',
  thesis:  '#a78bfa',
}

const typeLabels: Record<string, string> = {
  voice: 'VOICE', theme: 'THEME', holding: 'HOLDING', thesis: 'THESIS',
}

const dirStyle = (d: string) => ({
  up:    { color: '#34d399', label: '↑' },
  down:  { color: '#f87171', label: '↓' },
  watch: { color: '#fbbf24', label: '→' },
}[d] ?? { color: '#94a3b8', label: '—' })

export default function SignalPanel() {
  const {
    selectNode, setHighlightedNodes, focusNode, activeAxis,
    activeSignalIdx, setActiveSignalIdx,
    signalFocusActive, setSignalFocusActive,
  } = useMapStore()

  const total = thesisValidationSignals.length
  const takeaway = thesisValidationSignals[activeSignalIdx]
  const thesis = theses.find(t => t.id === takeaway?.thesisId)
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [noteSubmitted, setNoteSubmitted] = useState(false)
  const [alertOn, setAlertOn] = useState(false)

  const eg = useMemo(() => buildGraph(), [])

  // Auto-highlight the signal path whenever the active signal changes
  useEffect(() => {
    if (!signalFocusActive || !takeaway) return
    const connected = new Set<string>()
    for (const step of takeaway.chain) {
      // depth=1: chain nodes + their direct neighbors only — keeps the map focused
      getConnectedSubgraph(eg, step.node, 'all', 1).forEach(id => connected.add(id))
    }
    setHighlightedNodes(connected)
  }, [activeSignalIdx, signalFocusActive, eg, takeaway, setHighlightedNodes])

  const handleNodeClick = (nodeId: string) => {
    const entity = eg.nodes.get(nodeId)
    if (!entity) return
    const axis = activeAxis === 'all' ? 'all' : activeAxis as any
    const connected = getConnectedSubgraph(eg, nodeId, axis, 3)
    const neighbors = getNeighbors(eg, nodeId)
    setHighlightedNodes(connected)
    selectNode(nodeId, entity, neighbors)
    focusNode(nodeId)
  }

  const prev = () => setActiveSignalIdx((activeSignalIdx - 1 + total) % total)
  const next = () => setActiveSignalIdx((activeSignalIdx + 1) % total)

  const handleExploreToggle = () => {
    if (signalFocusActive) {
      setSignalFocusActive(false)
      selectNode(null, null, [])
      setHighlightedNodes(new Set())
    } else {
      setSignalFocusActive(true)
    }
  }

  const chainSteps   = takeaway.chain.filter(s => s.type !== 'holding')
  const chainHoldings = takeaway.chain.filter(s => s.type === 'holding')

  return (
    <div className="signal-panel">

      {/* ── Header ── */}
      <div className="sp-header">
        <div className="sp-header-left">
          <Zap size={13} className="sp-icon" />
          <span className="sp-label">Today&apos;s Signal</span>
          {signalFocusActive && <span className="signal-live-dot" title="Map is focused on this signal" />}
        </div>
        <div className="sp-nav">
          <button className="sp-nav-btn" onClick={prev}><ChevronLeft size={12} /></button>
          <span className="sp-count">{activeSignalIdx + 1} / {total}</span>
          <button className="sp-nav-btn" onClick={next}><ChevronRight size={12} /></button>
        </div>
      </div>

      {/* ── Scrollable body ── */}
      <div className="sp-body">

        {/* Thesis status + headline */}
        {takeaway.status && (() => {
          const sc = { validated: '#34d399', challenged: '#f87171', neutral: '#94a3b8' }[takeaway.status] ?? '#94a3b8'
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4,
                background: sc + '18', color: sc, border: `1px solid ${sc}44`, letterSpacing: '0.08em' }}>
                {takeaway.status.toUpperCase()}
              </span>
              {thesis && (
                <span style={{ fontSize: 9, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  {thesis.direction.toUpperCase()} · {thesis.title}
                </span>
              )}
            </div>
          )
        })()}
        <h2 className="sp-headline">{takeaway.headline}</h2>

        {/* Causal chain as a vertical flow */}
        <div className="sp-section-label">The chain</div>
        <div className="sp-chain-flow">
          {chainSteps.map((step, i) => {
            const color = typeColors[step.type] ?? '#888'
            return (
              <div key={step.node} className="sp-chain-step">
                <button
                  className="sp-chain-node"
                  style={{ borderLeftColor: color }}
                  onClick={() => handleNodeClick(step.node)}
                >
                  <span className="sp-chain-dot" style={{ background: color }} />
                  <div className="sp-chain-info">
                    <span className="sp-chain-type" style={{ color }}>{typeLabels[step.type]}</span>
                    <span className="sp-chain-label">{step.label}</span>
                  </div>
                </button>
                {(i < chainSteps.length - 1 || chainHoldings.length > 0) && (
                  <div className="sp-chain-connector" />
                )}
              </div>
            )
          })}

          {chainHoldings.length > 0 && (
            <div className="sp-chain-holdings">
              {chainHoldings.map(step => (
                <button
                  key={step.node}
                  className="sp-holding-btn"
                  onClick={() => handleNodeClick(step.node)}
                >
                  {step.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Mechanism */}
        <div className="sp-mechanism">{takeaway.mechanism}</div>

        {/* Portfolio impact */}
        <div className="sp-section-label">Your positions</div>
        <div className="sp-impact-row">
          {takeaway.affectedHoldings.map((h: { id: string; ticker: string; direction: string }) => {
            const ds = dirStyle(h.direction)
            return (
              <button
                key={h.id}
                className="sp-impact-chip"
                style={{ borderColor: ds.color + '55', color: ds.color }}
                onClick={() => handleNodeClick(h.id)}
              >
                {h.ticker} <span className="sp-chip-dir">{ds.label}</span>
              </button>
            )
          })}
        </div>

        {/* Summary */}
        <p className="sp-summary">{takeaway.summary}</p>

        {/* Note input */}
        {noteOpen && (
          <div className="sp-note-area">
            <textarea
              className="sp-note-input"
              placeholder="Your read on this signal…"
              value={noteText}
              onChange={e => setNoteText(e.target.value)}
              rows={3}
              autoFocus
            />
            <div className="sp-note-btns">
              <button className="sp-note-cancel" onClick={() => { setNoteOpen(false); setNoteText('') }}>Cancel</button>
              <button className="sp-note-submit" onClick={() => {
                if (noteText.trim()) { setNoteSubmitted(true); setNoteOpen(false) }
              }}>Note it →</button>
            </div>
          </div>
        )}
      </div>

      {/* ── Footer actions ── */}
      <div className="sp-footer">
        <div className="sp-action-row">
          <button
            className={`sp-action-btn ${alertOn ? 'active' : ''}`}
            onClick={() => setAlertOn(!alertOn)}
          >
            {alertOn ? '◉ Alert on' : '◯ Alert'}
          </button>
          <button
            className={`sp-action-btn ${noteSubmitted ? 'noted' : ''} ${noteOpen ? 'active' : ''}`}
            onClick={() => {
              if (noteSubmitted) { setNoteSubmitted(false); setNoteOpen(true) }
              else setNoteOpen(!noteOpen)
            }}
          >
            {noteSubmitted ? '✓ Noted' : '✎ Note'}
          </button>
          <button
            className={`sp-explore-btn ${!signalFocusActive ? 'exploring' : ''}`}
            onClick={handleExploreToggle}
          >
            {signalFocusActive ? 'Explore →' : '↩ Signal'}
          </button>
        </div>
      </div>

    </div>
  )
}
