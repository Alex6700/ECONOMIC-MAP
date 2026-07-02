'use client'

import { useMemo } from 'react'
import { holdings } from '@/lib/data/seed'
import { useMapStore } from '@/lib/store'
import { buildGraph, getConnectedSubgraph, getNeighbors } from '@/lib/engine/graph'

export default function HoldingsStrip() {
  const { selectedNodeId, selectNode, setHighlightedNodes, focusNode, activeAxis } = useMapStore()
  const eg = useMemo(() => buildGraph(), [])

  const handleClick = (id: string) => {
    if (id === selectedNodeId) {
      selectNode(null, null, [])
      setHighlightedNodes(new Set())
      return
    }
    const entity = eg.nodes.get(id)
    if (!entity) return
    const axis = activeAxis === 'all' ? 'all' : activeAxis as any
    const connected = getConnectedSubgraph(eg, id, axis, 3)
    const neighbors = getNeighbors(eg, id)
    setHighlightedNodes(connected)
    selectNode(id, entity, neighbors)
    focusNode(id)
  }

  return (
    <div className="holdings-strip">
      <span className="holdings-strip-label">YOUR PORTFOLIO</span>
      {holdings.map(h => (
        <button
          key={h.id}
          className={`holding-chip ${selectedNodeId === h.id ? 'active' : ''}`}
          onClick={() => handleClick(h.id)}
          title={h.name}
        >
          {h.ticker}
        </button>
      ))}
    </div>
  )
}
