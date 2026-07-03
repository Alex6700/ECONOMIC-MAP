'use client'

// ─── Belief composer (Beliefs rebuild) ────────────────────────────────────────
//
// "Say what you believe — the market will talk back." Types a belief in plain
// words, "Test it" runs the same matching the board uses (keyword overlap
// against theme label/description — a stand-in for real semantic matching
// until there's a backend embeddings index) and previews the three verdicts
// before anything is added to the worldview.

import { useState } from 'react'
import type { EngineGraph } from '@/lib/engine/types'
import { matchThemesForText, freeformRow } from '@/lib/engine/worldview'

interface Props {
  graph: EngineGraph
  onAdd: (text: string) => void
}

export default function BeliefComposer({ graph, onAdd }: Props) {
  const [text, setText] = useState('')
  const [tested, setTested] = useState<string | null>(null)

  const matched = tested ? matchThemesForText(tested) : []
  const preview = tested ? freeformRow('preview', tested, matched, graph) : null
  const heldCount = preview?.moneyHoldings.filter(h => h.held).length ?? 0
  const proposedCount = (preview?.moneyHoldings.length ?? 0) - heldCount

  const handleTest = () => {
    if (text.trim().length === 0) return
    setTested(text.trim())
  }

  const handleAdd = () => {
    if (!tested) return
    onAdd(tested)
    setText('')
    setTested(null)
  }

  return (
    <div className="belief-composer">
      <div className="belief-composer-row">
        <input
          type="text"
          className="belief-composer-input"
          placeholder="Say what you believe — the market will talk back"
          value={text}
          onChange={e => { setText(e.target.value); if (tested) setTested(null) }}
          onKeyDown={e => { if (e.key === 'Enter') handleTest() }}
        />
        <button type="button" className="belief-composer-test-btn" onClick={handleTest}>
          Test it →
        </button>
      </div>

      {preview && (
        <div className="belief-composer-preview">
          {matched.length > 0 ? (
            <>
              <span className="belief-composer-chip belief-composer-chip-themes">
                Nearest theme{matched.length > 1 ? 's' : ''}: {matched.map(t => t.label).join(', ')}
              </span>
              <span className={`belief-composer-chip ${heldCount > 0 ? 'belief-composer-chip-good' : 'belief-composer-chip-bad'}`}>
                {heldCount > 0
                  ? `Partially coherent — ${heldCount} position${heldCount === 1 ? '' : 's'} align${heldCount === 1 ? 's' : ''}`
                  : 'Unexpressed — no positions align yet'}
                {proposedCount > 0 ? `, ${proposedCount} proposed` : ''}
              </span>
              <span className="belief-composer-chip">
                {preview.marketSupports + preview.marketRefutes > 0
                  ? `${preview.marketSupports} claims support · ${preview.marketRefutes} refute`
                  : 'No management claims on record yet'}
              </span>
            </>
          ) : (
            <span className="belief-composer-chip belief-composer-chip-bad">
              No existing theme matches closely enough — it&rsquo;ll join your board as a stated view with no market read yet.
            </span>
          )}
          <button type="button" className="belief-composer-add-btn" onClick={handleAdd}>
            Add to worldview
          </button>
        </div>
      )}
    </div>
  )
}
