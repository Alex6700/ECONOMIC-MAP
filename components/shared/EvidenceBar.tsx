'use client'

// ─── EvidenceBar (V2_SPEC.md §2.4) ────────────────────────────────────────────
//
// Extracted from ChainRail.tsx's `cr-thesis-chip` before→after evidence track
// (prev-quarter marker + current-quarter fill + signed delta label), faithful
// to that original visual, but generalized into its own component so Pulse's
// "portfolio" story-type card can reuse it outside a chain rail. ChainRail
// itself keeps its own inline version unchanged (see ChainRail.tsx) — this is
// a parallel extraction, not a shared import, so far_connection's existing
// visual output is guaranteed not to change.
//
// Per the zero-truncation rule (§2.5): the title wraps (white-space: normal,
// overflow-wrap: break-word) instead of being sliced — the old `cr-thesis-title`
// truncated with `slice(0, 33) + '…'` and no tooltip; this component never
// truncates its primary label.

interface Props {
  title: string
  current: number // 0–1
  prev: number // 0–1
  onClick?: () => void
}

export default function EvidenceBar({ title, current, prev, onClick }: Props) {
  const delta = Math.round((current - prev) * 100)
  const deltaStr = delta >= 0 ? `+${delta}pts` : `${delta}pts`
  const deltaColor = delta >= 0 ? '#34d399' : '#f87171'

  const inner = (
    <>
      <div className="evidence-bar-title">{title}</div>
      <div className="evidence-bar-row">
        <div className="evidence-bar-track">
          <div
            className="evidence-bar-fill"
            style={{ width: `${Math.round(current * 100)}%`, background: deltaColor }}
          />
          <div className="evidence-bar-prev-marker" style={{ left: `${Math.round(prev * 100)}%` }} />
        </div>
        <span className="evidence-bar-delta" style={{ color: deltaColor }}>
          {deltaStr}
        </span>
      </div>
    </>
  )

  if (onClick) {
    return (
      <button type="button" className="evidence-bar evidence-bar-clickable" onClick={onClick}>
        {inner}
      </button>
    )
  }

  return <div className="evidence-bar">{inner}</div>
}
