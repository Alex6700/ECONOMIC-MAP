'use client'

import { ChevronRight } from 'lucide-react'
import type { GraphEntity, Voice, Theme, Thesis, Instrument, EngineGraph } from '@/lib/engine/types'
import type { NeighborInfo } from '@/lib/engine/graph'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { VoiceContent, ThemeContent, ThesisContent, HoldingContent } from '@/components/SoWhatPanel'

interface Props {
  entity: GraphEntity
  neighbors: NeighborInfo[]
  graph: EngineGraph
  metrics: GraphMetrics | null
  onClose: () => void
  onNavigate: (nodeId: string) => void
}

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

function getTitle(entity: GraphEntity): string {
  switch (entity.type) {
    case 'holding': return `${(entity as Instrument).name} (${(entity as Instrument).ticker})`
    case 'voice':   return `${(entity as Voice).speaker} · ${(entity as Voice).company}`
    case 'thesis':  return (entity as Thesis).title
    case 'theme':   return (entity as Theme).label
  }
}

export default function EntityDrawer({ entity, neighbors, graph, metrics, onClose, onNavigate }: Props) {
  const color = typeColors[entity.type] ?? '#999'

  return (
    <>
      {/* Scrim */}
      <div className="entity-drawer-scrim" onClick={onClose} />

      {/* Drawer */}
      <div className="entity-drawer">
        {/* Header */}
        <div className="entity-drawer-header">
          <div className="entity-drawer-header-left">
            <span
              className="entity-drawer-type-badge"
              style={{ backgroundColor: color + '22', color }}
            >
              {typeLabels[entity.type]}
            </span>
            <span className="entity-drawer-title" title={getTitle(entity)}>
              {getTitle(entity)}
            </span>
          </div>
          <button className="entity-drawer-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="entity-drawer-body">
          {entity.type === 'voice'   && <VoiceContent v={entity as Voice} />}
          {entity.type === 'theme'   && <ThemeContent t={entity as Theme} metrics={metrics} />}
          {entity.type === 'thesis'  && (
            <ThesisContent
              th={entity as Thesis}
              neighbors={neighbors}
              eg={graph}
              metrics={metrics}
            />
          )}
          {entity.type === 'holding' && (
            <HoldingContent
              h={entity as Instrument}
              neighbors={neighbors}
              eg={graph}
              metrics={metrics}
            />
          )}

          {/* Connections */}
          {neighbors.length > 0 && (
            <div className="panel-section">
              <div className="panel-section-title">
                <ChevronRight size={12} />
                Connections ({neighbors.length})
              </div>
              <div className="neighbors-list">
                {neighbors.map((n) => (
                  <div
                    key={n.edge.id}
                    className="neighbor-row"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      const nbEntity = graph.nodes.get(n.nodeId)
                      if (nbEntity) onNavigate(n.nodeId)
                    }}
                  >
                    <div className="neighbor-top">
                      <span className="neighbor-type" style={{ color: typeColors[n.entity.type] ?? '#999' }}>
                        {typeLabels[n.entity.type]}
                      </span>
                      <span className="neighbor-label" style={{ color: typeColors[n.entity.type] ?? '#999' }}>
                        {n.entity.type === 'holding' ? (n.entity as Instrument).ticker
                         : n.entity.type === 'voice'  ? (n.entity as Voice).speaker
                         : n.entity.type === 'thesis' ? (n.entity as Thesis).title
                         : (n.entity as Theme).label}
                      </span>
                      <span
                        className="neighbor-axis"
                        style={{
                          backgroundColor: (axisColors[n.edge.axis] ?? '#60a5fa') + '22',
                          color: axisColors[n.edge.axis] ?? '#60a5fa',
                        }}
                      >
                        {n.edge.axis}
                      </span>
                      <span className={`neighbor-sign ${n.edge.sign}`}>
                        {n.edge.sign === 'positive' ? '↑' : n.edge.sign === 'negative' ? '↓' : '—'}
                      </span>
                      <div className="neighbor-strength-bar">
                        <div
                          className="strength-fill"
                          style={{
                            width: `${n.edge.strength * 100}%`,
                            backgroundColor: typeColors[n.entity.type] ?? '#999',
                          }}
                        />
                      </div>
                    </div>
                    <div className="neighbor-mechanism">{n.edge.mechanismText}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
