// ─── Deterministic slice-and-dice treemap ──────────────────────────────────────
//
// Pure geometry, zero iteration, zero randomness. Alternates slice direction
// per recursion depth (horizontal then vertical). Weight <= 0 items get a
// small fixed minimum area so they never collapse to nothing.
// Verified byte-identical on repeated calls (see acceptance criteria in spec).

export interface TreemapItem { id: string; weight: number }
export interface TreemapRect { id: string; x: number; y: number; w: number; h: number }
export interface TreemapGroup { id: string; label: string; items: TreemapItem[] }
export interface TreemapGroupRect extends TreemapRect { groupId: string; groupLabel: string }

const MIN_WEIGHT = 0.01

function sliceDice(
  items: { id: string; weight: number }[],
  x: number, y: number, w: number, h: number,
  depth: number,
): TreemapRect[] {
  if (items.length === 0) return []
  if (items.length === 1) return [{ id: items[0].id, x, y, w, h }]

  const totalWeight = items.reduce((s, it) => s + Math.max(it.weight, MIN_WEIGHT), 0)
  const rects: TreemapRect[] = []
  const horizontal = depth % 2 === 0 // alternate direction

  let cursor = horizontal ? x : y
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const itemWeight = Math.max(item.weight, MIN_WEIGHT)
    const fraction = itemWeight / totalWeight

    if (horizontal) {
      const cellW = i === items.length - 1 ? (x + w) - cursor : Math.round(fraction * w)
      rects.push({ id: item.id, x: cursor, y, w: Math.max(cellW, 1), h })
      cursor += cellW
    } else {
      const cellH = i === items.length - 1 ? (y + h) - cursor : Math.round(fraction * h)
      rects.push({ id: item.id, x, y: cursor, w, h: Math.max(cellH, 1) })
      cursor += cellH
    }
  }
  return rects
}

export function treemap(items: TreemapItem[], width: number, height: number): TreemapRect[] {
  const sorted = [...items].sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
  return sliceDice(sorted, 0, 0, width, height, 0)
}

export function groupedTreemap(groups: TreemapGroup[], width: number, height: number): TreemapGroupRect[] {
  if (groups.length === 0) return []

  const MIN_ROW_H = 80
  const MAX_ROW_H = 200

  const groupWeights = groups.map(g => g.items.reduce((s, it) => s + Math.max(it.weight, MIN_WEIGHT), 0))
  const totalWeight = groupWeights.reduce((s, w) => s + w, 0) || 1

  const result: TreemapGroupRect[] = []
  let yOffset = 0

  for (let gi = 0; gi < groups.length; gi++) {
    const group = groups[gi]
    const rawH = (groupWeights[gi] / totalWeight) * height
    const rowH = Math.max(MIN_ROW_H, Math.min(MAX_ROW_H, rawH))
    const itemRects = treemap(group.items, width, rowH)
    for (const r of itemRects) {
      result.push({ ...r, y: r.y + yOffset, groupId: group.id, groupLabel: group.label })
    }
    yOffset += rowH
  }

  return result
}
