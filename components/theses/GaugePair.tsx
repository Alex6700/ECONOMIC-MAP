'use client'

// ─── Twin conviction/evidence gauges (V2_SPEC.md §3.2) ────────────────────────
//
// Conviction above evidence, same 0-100 scale, both bars starting at the same
// x=0 with identical track width (achieved by giving the label/value columns
// on both rows the same fixed widths, so the flex-1 track between them lines
// up pixel-for-pixel) — the visual gap between the two fills IS the
// conviction-vs-evidence gap. This is the single most important visual in
// Beliefs. When |gap| >= 25pts, an elbow-connector bracket + label renders
// between the two rows, occupying the same column widths so it stays aligned.

interface Props {
  convictionPct: number
  evidencePct: number
  convColor: string
  evColor: string
}

export default function GaugePair({ convictionPct, evidencePct, convColor, evColor }: Props) {
  const gap = convictionPct - evidencePct
  const showBracket = Math.abs(gap) >= 25
  const bracketColor = gap > 0 ? '#fbbf24' : '#34d399'
  const label = gap > 0 ? `conviction ahead by ${gap}pts` : `evidence ahead by ${Math.abs(gap)}pts`

  return (
    <div className="gauge-pair">
      <div className="gauge-row">
        <span className="gauge-label">Conviction</span>
        <div className="gauge-track">
          <div className="gauge-fill" style={{ width: `${convictionPct}%`, background: convColor }} />
        </div>
        <span className="gauge-value" style={{ color: convColor }}>{convictionPct}%</span>
      </div>

      {showBracket && (
        <div className="gauge-bracket-row">
          <span className="gauge-bracket-spacer-left" aria-hidden="true" />
          <div className="gauge-bracket-track">
            <svg
              className="gauge-bracket-svg"
              viewBox="0 0 100 20"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polyline
                points={`${convictionPct},0 ${convictionPct},10 ${evidencePct},10 ${evidencePct},20`}
                fill="none"
                stroke={bracketColor}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <span className="gauge-bracket-label" style={{ color: bracketColor }}>{label}</span>
          </div>
          <span className="gauge-bracket-spacer-right" aria-hidden="true" />
        </div>
      )}

      <div className="gauge-row">
        <span className="gauge-label">Evidence</span>
        <div className="gauge-track">
          <div className="gauge-fill" style={{ width: `${evidencePct}%`, background: evColor }} />
        </div>
        <span className="gauge-value" style={{ color: evColor }}>{evidencePct}%</span>
      </div>
    </div>
  )
}
