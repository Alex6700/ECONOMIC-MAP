'use client'

// ─── Belief branch diagram (Beliefs rebuild) ──────────────────────────────────
//
// A compact issue tree for one belief: the belief itself on the left, the
// themes it's built on in the middle, and — fanned out on the right — the
// holdings expressing it (solid = held, dashed = a proposed expression you
// don't own yet) and the voices the market has weighed in with (green ring =
// supports, red ring = refutes). Same fixed-coordinate-space + bezier-
// connector approach as ChainRail/ThreadTree, sized for a single belief
// rather than an arbitrary causal chain.

import Link from 'next/link'
import type { EngineGraph } from '@/lib/engine/types'
import type { WorldviewRow } from '@/lib/engine/worldview'
import { aggregatedChorus } from '@/lib/engine/worldview'
import { themes as allThemes } from '@/lib/data/seed'

interface Props {
  row: WorldviewRow
  graph: EngineGraph
}

const W = 860
const THEME_ROW_H = 52
const TOP_PAD = 16
const COL_ROOT_X = 0
const COL_THEME_X = 300
const COL_LEAF_X = 520

function bezier(x1: number, y1: number, x2: number, y2: number): string {
  const midX = (x1 + x2) / 2
  return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`
}

export default function BeliefBranch({ row, graph }: Props) {
  const themeEntities = row.themeIds
    .map(id => allThemes.find(t => t.id === id))
    .filter((t): t is NonNullable<typeof t> => !!t)

  const chorus = aggregatedChorus(row.themeIds, graph)
  const supports = chorus.filter(c => c.stance === 'supports')
  const refutes = chorus.filter(c => c.stance === 'refutes')
  const proposed = row.moneyHoldings.filter(h => !h.held)
  const held = row.moneyHoldings.filter(h => h.held)

  const themeCount = Math.max(themeEntities.length, 1)

  // Theme chips form a simple top-down list (never vertically centered against
  // the leaf column's own height, which is independent and usually taller) —
  // the root connects to their vertical midpoint. The leaf column's height
  // drives the overall diagram height; the theme list just needs to fit
  // within whatever that turns out to be.
  const leafRows = 2 /* group labels */
    + (held.length + proposed.length > 0 ? 1 : 0.6)
    + (supports.length + refutes.length > 0 ? 1 : 0.6)
  const leafHeight = TOP_PAD + leafRows * 28
  const themeListHeight = TOP_PAD + themeCount * THEME_ROW_H
  const height = Math.max(leafHeight, themeListHeight, 130)

  const themeYs = themeEntities.map((_, i) => TOP_PAD + (i + 0.5) * THEME_ROW_H)
  const rootY = themeYs.length > 0 ? (themeYs[0] + themeYs[themeYs.length - 1]) / 2 : height / 2

  return (
    <div className="belief-branch">
      <svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="xMidYMid meet" className="belief-branch-svg">
        {themeEntities.map((t, i) => (
          <path
            key={t.id}
            d={bezier(COL_ROOT_X + 140, rootY, COL_THEME_X, themeYs[i])}
            fill="none"
            stroke="#3a3a5a"
            strokeWidth={1.25}
          />
        ))}
        {themeEntities.length === 0 && (
          <path d={bezier(COL_ROOT_X + 140, rootY, COL_THEME_X, rootY)} fill="none" stroke="#3a3a5a" strokeWidth={1.25} />
        )}
      </svg>

      <div className="belief-branch-overlay">
        <div className="belief-branch-root" style={{ top: rootY - 20, left: COL_ROOT_X, width: 140 }}>
          <div className="belief-branch-root-label">{row.label}</div>
        </div>

        {themeEntities.map((t, i) => (
          <div
            key={t.id}
            className="belief-branch-theme-chip"
            style={{ top: themeYs[i] - 14, left: COL_THEME_X }}
          >
            {t.label}
            <span className="belief-branch-theme-status">●{t.status}</span>
          </div>
        ))}
        {themeEntities.length === 0 && (
          <div className="belief-branch-theme-chip belief-branch-theme-empty" style={{ top: rootY - 14, left: COL_THEME_X }}>
            no matched theme yet
          </div>
        )}

        <div className="belief-branch-leaf-col" style={{ left: COL_LEAF_X }}>
          <div className="belief-branch-leaf-group-label">Expressed by</div>
          <div className="belief-branch-leaf-row">
            {held.map(h => (
              <span key={h.ticker} className="belief-branch-holding-chip held">{h.ticker}</span>
            ))}
            {proposed.map(h => (
              <span key={h.ticker} className="belief-branch-holding-chip proposed" title="Proposed — not yet in your portfolio">
                + {h.ticker}
              </span>
            ))}
            {held.length === 0 && proposed.length === 0 && (
              <span className="belief-branch-leaf-empty">no connected holdings</span>
            )}
          </div>

          <div className="belief-branch-leaf-group-label">The market says</div>
          <div className="belief-branch-leaf-row">
            {supports.map(c => (
              <span
                key={c.voice.id}
                className="belief-branch-voice-chip supports"
                title={`${c.voice.speaker}, ${c.voice.company} — supports`}
                style={{ background: c.voice.avatarColor + '28', color: c.voice.avatarColor }}
              >
                {c.voice.avatarInitials}
              </span>
            ))}
            {refutes.map(c => (
              <span
                key={c.voice.id}
                className="belief-branch-voice-chip refutes"
                title={`${c.voice.speaker}, ${c.voice.company} — refutes`}
                style={{ background: c.voice.avatarColor + '28', color: c.voice.avatarColor }}
              >
                {c.voice.avatarInitials}
              </span>
            ))}
            {supports.length === 0 && refutes.length === 0 && (
              <span className="belief-branch-leaf-empty">no voices on record yet</span>
            )}
          </div>
        </div>
      </div>

      {row.primaryThemeId && (
        <Link href={`/threads/${row.primaryThemeId}`} className="belief-branch-threads-link">
          Open full tree in Threads →
        </Link>
      )}
    </div>
  )
}
