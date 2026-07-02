'use client'

import { useEffect, useMemo, useState } from 'react'
import { thesisValidationSignals as dailyTakeaways } from '@/lib/data/seed'
import { useMapStore } from '@/lib/store'
import { buildGraph, getConnectedSubgraph, getNeighbors } from '@/lib/engine/graph'
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Zap } from 'lucide-react'

const typeColors: Record<string, string> = {
  voice:   '#fb923c',
  theme:   '#60a5fa',
  holding: '#f59e0b',
  thesis:  '#a78bfa',
}

const directionStyle = (d: string) => ({
  up:    { color: '#34d399', label: '↑' },
  down:  { color: '#f87171', label: '↓' },
  watch: { color: '#fbbf24', label: '→' },
}[d] ?? { color: '#94a3b8', label: '—' })

export default function TakeawayCard() {
  const {
    takeawayCollapsed, toggleTakeaway,
    selectNode, setHighlightedNodes, focusNode, activeAxis,
    activeSignalIdx, setActiveSignalIdx,
    signalFocusActive, setSignalFocusActive,
  } = useMapStore()

  const total = dailyTakeaways.length
  const takeaway = dailyTakeaways[activeSignalIdx]

  const [noteOpen, setNoteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [noteSubmitted, setNoteSubmitted] = useState(false)
  const [alertOn, setAlertOn] = useState(false)

  const eg = useMemo(() => buildGraph(), [])

  // When the active signal changes (or on mount), auto-highlight that path in the map.
  // We set highlightedNodes without calling selectNode — no panel opens automatically.
  useEffect(() => {
    if (!signalFocusActive || !takeaway) return
    const connected = new Set<string>()
    // union of 3-hop subgraphs for each chain step
    for (const step of takeaway.chain) {
      getConnectedSubgraph(eg, step.node, 'all', 3).forEach(id => connected.add(id))
    }
    setHighlightedNodes(connected)
  }, [activeSignalIdx, signalFocusActive, eg, takeaway, setHighlightedNodes])

  // When the user explicitly clicks a chain node — open the panel too
  const handleChainClick = (nodeId: string) => {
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

  const handleExploreToggle = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (signalFocusActive) {
      setSignalFocusActive(false)
      selectNode(null, null, [])
      setHighlightedNodes(new Set())
    } else {
      setSignalFocusActive(true)
    }
  }

  const handleNoteSubmit = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (noteText.trim()) {
      setNoteSubmitted(true)
      setNoteOpen(false)
    }
  }

  return (
    <div className={`takeaway-card ${takeawayCollapsed ? 'collapsed' : ''}`}>
      <div className="takeaway-header" onClick={toggleTakeaway}>
        <div className="takeaway-header-left">
          <Zap size={14} className="takeaway-icon" />
          <span className="takeaway-label">Today&apos;s Signal</span>
          {signalFocusActive && <span className="signal-live-dot" title="Map is focused on this signal" />}
          <span className="takeaway-date">{takeaway.date}</span>
        </div>
        {takeawayCollapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </div>

      {!takeawayCollapsed && (
        <>
          {/* Portfolio impact chips */}
          <div className="takeaway-impact-row">
            {takeaway.affectedHoldings.map((h: { id: string; ticker: string; direction: string }) => {
              const ds = directionStyle(h.direction)
              return (
                <button
                  key={h.id}
                  className="impact-chip"
                  style={{ borderColor: ds.color + '60', color: ds.color }}
                  onClick={(e) => { e.stopPropagation(); handleChainClick(h.id) }}
                  title={`Go to ${h.ticker}`}
                >
                  {h.ticker} <span className="impact-arrow">{ds.label}</span>
                </button>
              )
            })}
          </div>

          <div className="takeaway-headline">{takeaway.headline}</div>

          <div className="takeaway-chain">
            {takeaway.chain.map((step: { node: string; label: string; type: string }, i: number) => (
              <span key={step.node} className="chain-sequence">
                <button
                  className="chain-node chain-node-btn"
                  style={{ borderColor: typeColors[step.type], color: typeColors[step.type] }}
                  onClick={(e) => { e.stopPropagation(); handleChainClick(step.node) }}
                  title={`Explore ${step.label} in the map`}
                >
                  {step.label}
                </button>
                {i < takeaway.chain.length - 1 && (
                  <span className="chain-arrow">→</span>
                )}
              </span>
            ))}
          </div>

          <div className="takeaway-mechanism">{takeaway.mechanism}</div>

          <p className="takeaway-body">{takeaway.summary}</p>

          {/* Note input area */}
          {noteOpen && (
            <div className="takeaway-note-area" onClick={e => e.stopPropagation()}>
              <textarea
                className="takeaway-note-input"
                placeholder="Your read on this signal…"
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
                rows={2}
                autoFocus
              />
              <div className="takeaway-note-actions">
                <button className="note-cancel-btn" onClick={(e) => { e.stopPropagation(); setNoteOpen(false); setNoteText('') }}>
                  Cancel
                </button>
                <button className="note-submit-btn" onClick={handleNoteSubmit}>
                  Note it →
                </button>
              </div>
            </div>
          )}

          {/* Action strip */}
          <div className="takeaway-actions">
            <button
              className={`takeaway-explore-btn ${!signalFocusActive ? 'exploring' : ''}`}
              onClick={handleExploreToggle}
              title={signalFocusActive ? 'Explore the full map freely' : 'Refocus the map on this signal'}
            >
              {signalFocusActive ? 'Explore map →' : '↩ Back to signal'}
            </button>
            <div className="takeaway-action-btns">
              <button
                className={`takeaway-action-btn ${alertOn ? 'active' : ''}`}
                onClick={(e) => { e.stopPropagation(); setAlertOn(!alertOn) }}
                title={alertOn ? 'Alert is on for this signal' : 'Set an alert for this signal'}
              >
                {alertOn ? '◉ Alert on' : '◯ Alert'}
              </button>
              <button
                className={`takeaway-action-btn ${noteSubmitted ? 'noted' : ''} ${noteOpen ? 'active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  if (noteSubmitted) { setNoteSubmitted(false); setNoteOpen(true) }
                  else setNoteOpen(!noteOpen)
                }}
                title="Add a conviction note"
              >
                {noteSubmitted ? '✓ Noted' : '✎ Note'}
              </button>
            </div>
          </div>

          {/* Signal navigation */}
          <div className="takeaway-nav">
            <button className="takeaway-nav-btn" onClick={(e) => { e.stopPropagation(); prev() }}>
              <ChevronLeft size={13} />
            </button>
            <div className="takeaway-dots">
              {dailyTakeaways.map((_: unknown, i: number) => (
                <button
                  key={i}
                  className={`takeaway-dot ${i === activeSignalIdx ? 'active' : ''}`}
                  onClick={(e) => { e.stopPropagation(); setActiveSignalIdx(i) }}
                />
              ))}
            </div>
            <button className="takeaway-nav-btn" onClick={(e) => { e.stopPropagation(); next() }}>
              <ChevronRight size={13} />
            </button>
            <span className="takeaway-count">{activeSignalIdx + 1} / {total}</span>
          </div>
        </>
      )}
    </div>
  )
}
