'use client'

// ─── Worldview board row (Beliefs rebuild) ────────────────────────────────────
//
// One row per belief, scored on the three verdicts (Mind/Money/Market) and
// ending in exactly one suggested action derived from its tension. Click
// anywhere on the row to expand BeliefDetail inline below it — never a side
// drawer, same rule as everywhere else in this app.

import type { WorldviewRow as Row } from '@/lib/engine/worldview'

interface Props {
  row: Row
  isExpanded: boolean
  onToggle: () => void
}

const TENSION_META: Record<Row['tension'], { rowClass: string; action: (r: Row) => string }> = {
  unconfirmed: {
    rowClass: 'wv-row-unconfirmed',
    action: () => 'Your money believes this. Do you?',
  },
  market_disagrees: {
    rowClass: 'wv-row-disagrees',
    action: () => 'Market disagrees — read the case',
  },
  unexpressed: {
    rowClass: 'wv-row-unexpressed',
    action: (r) => {
      const proposed = r.moneyHoldings.filter(h => !h.held)
      return proposed.length > 0
        ? `Unexpressed — ${proposed.map(h => h.ticker).slice(0, 3).join(', ')} align${proposed.length === 1 ? 's' : ''}`
        : 'Unexpressed — no connected holdings yet'
    },
  },
  quiet: {
    rowClass: 'wv-row-quiet',
    action: () => 'All three agree — nothing to do',
  },
}

function MindCell({ row }: { row: Row }) {
  if (!row.mindConfirmed) return <span className="wv-cell wv-cell-unknown">?</span>
  if (row.mindScore === null) return <span className="wv-cell wv-cell-good">● stated</span>
  const cls = row.mindScore >= 65 ? 'wv-cell-good' : row.mindScore >= 40 ? 'wv-cell-mid' : 'wv-cell-bad'
  return <span className={`wv-cell ${cls}`}>● {row.mindScore}</span>
}

function MoneyCell({ row }: { row: Row }) {
  const heldCount = row.moneyHoldings.filter(h => h.held).length
  if (heldCount === 0) return <span className="wv-cell wv-cell-bad">○ 0</span>
  return <span className="wv-cell wv-cell-good">● {heldCount} pos</span>
}

function MarketCell({ row }: { row: Row }) {
  if (row.marketScore !== null) {
    const cls = row.marketScore >= 65 ? 'wv-cell-good' : row.marketScore >= 30 ? 'wv-cell-mid' : 'wv-cell-bad'
    return <span className={`wv-cell ${cls}`}>● {row.marketScore}</span>
  }
  if (row.marketSupports === 0 && row.marketRefutes === 0) return <span className="wv-cell wv-cell-unknown">○</span>
  const cls = row.marketRefutes > row.marketSupports ? 'wv-cell-bad' : 'wv-cell-mid'
  return <span className={`wv-cell ${cls}`}>◐ {row.marketSupports}v{row.marketRefutes}</span>
}

export default function WorldviewRow({ row, isExpanded, onToggle }: Props) {
  const meta = TENSION_META[row.tension]

  return (
    <button
      type="button"
      className={`wv-row ${meta.rowClass}${isExpanded ? ' expanded' : ''}`}
      onClick={onToggle}
      aria-expanded={isExpanded}
    >
      <span className="wv-row-label">
        {row.label}
        {row.kind === 'inferred' && <span className="wv-row-kind-tag">inferred</span>}
        {row.kind === 'freeform' && <span className="wv-row-kind-tag">yours</span>}
      </span>
      <span className="wv-row-col"><MindCell row={row} /></span>
      <span className="wv-row-col"><MoneyCell row={row} /></span>
      <span className="wv-row-col"><MarketCell row={row} /></span>
      <span className="wv-row-action">{meta.action(row)}</span>
    </button>
  )
}
