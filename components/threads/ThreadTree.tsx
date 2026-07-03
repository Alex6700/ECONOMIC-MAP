'use client'

// ─── ThreadTree (V2_SPEC.md §5.2) ──────────────────────────────────────────
//
// The generalized issue-tree drill-down. Absorbs/generalizes ChainRail's
// fixed causal chain into an open-ended tree the user drills through by
// hand — see components/briefing/ChainRail.tsx for the pattern this
// replaces (read-only reference, not imported here; Threads is a new,
// separate, more general tree UI).
//
// Structure:
//   - Root header card (this component's own top section) — EvidenceDrilldown
//     collapsed by default.
//   - Vertical axis: direct graph neighbors of "deeper" types, rendered as an
//     accordion tree (plain nested <div>s, padding-left scaled by depth).
//   - Horizontal axis: for the root and any expanded child, a "Related
//     themes →" chip row of other themes within semanticDistance <= 0.7,
//     excluding the node itself and its own vertical children/ancestors.
//     Clicking a chip is a full route navigation to that theme's own Threads
//     page, appending the *current page's root* to the `?trail=` breadcrumb.
//
// No side drawers anywhere on this page; the whole column is capped at
// ~760px so it reads as a single scannable document (§5.2).

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { EngineGraph, GraphEntity, Theme } from '@/lib/engine/types'
import type { GraphMetrics } from '@/lib/engine/metrics'
import { buildGraph, getNeighbors } from '@/lib/engine/graph'
import { computeMetrics } from '@/lib/engine/metrics'
import { semanticDistance, classifyMomentum } from '@/lib/engine/distance'
import { themeConsensusHistory } from '@/lib/data/history'
import { themes as allThemes, thesisValidationSignals } from '@/lib/data/seed'
import EvidenceDrilldown from '@/components/shared/EvidenceDrilldown'

interface Props {
  rootId: string
  trail: string[] // previously-visited root ids, oldest first, from ?trail=
}

const MAX_TRAIL = 8
// semanticDistance returns 1 - Jaccard; capping at 0.7 is equivalent to the
// spec's "Jaccard similarity >= 0.3" threshold for "related enough to bridge to."
const RELATED_THEME_MAX_DISTANCE = 0.7

// ─── Labeling helpers ───────────────────────────────────────────────────────

function labelFor(entity: GraphEntity): string {
  switch (entity.type) {
    case 'holding': return `${entity.ticker} — ${entity.name}`
    case 'theme':   return entity.label
    case 'thesis':  return entity.title
    case 'voice':   return entity.speaker
  }
}

const TYPE_TAG: Record<GraphEntity['type'], string> = {
  theme: 'theme',
  thesis: 'thesis',
  holding: 'holding',
  voice: 'voice',
}

// ─── Vertical drill-down rule (V2_SPEC.md §5.2) ────────────────────────────
//
// Documented type-pair rule for what counts as a "deeper" vertical child of
// a given node:
//
//   - theme -> sub-theme:       other Theme rows whose `parentId` equals this
//     theme's own id. This seed graph has NO `CHILD_OF` edges at all (verified
//     by grep) — the theme hierarchy is expressed only through the data-level
//     `Theme.parentId` field, so this branch is a scan over `themes` from
//     lib/data/seed.ts, not a graph-edge traversal.
//   - theme -> holding | thesis: direct 1-hop graph neighbors (via
//     `getNeighbors`) whose type is `holding` or `thesis` — themes carry
//     direct IMPACTS/SUPPORTS edges to both in this dataset.
//   - thesis -> theme:           direct 1-hop neighbors of type `theme`.
//   - holding -> theme:          direct 1-hop neighbors of type `theme`.
//   - nothing ever drills into `voice` nodes vertically — voices are
//     terminal evidence, surfaced through EvidenceDrilldown's chorus list,
//     never as their own tree row.
//
// `excludeIds` is always the node's ancestor-id set (root down to this node's
// parent) so a thesis<->theme back-reference (e.g. TH_AI supports both C_AI
// and T_DATACENTER) can't loop the tree back on itself.
function getVerticalChildren(nodeId: string, graph: EngineGraph, excludeIds: Set<string>): GraphEntity[] {
  const entity = graph.nodes.get(nodeId)
  if (!entity) return []

  const seen = new Set<string>([nodeId])
  const out: GraphEntity[] = []
  const push = (id: string, ent: GraphEntity) => {
    if (excludeIds.has(id) || seen.has(id)) return
    seen.add(id)
    out.push(ent)
  }

  if (entity.type === 'theme') {
    // Sub-themes first (impact-ranked), then connected holdings/theses in
    // getNeighbors' existing edge-strength-descending order.
    const subThemes = allThemes.filter(t => t.parentId === nodeId).sort((a, b) => b.impact - a.impact)
    for (const t of subThemes) push(t.id, t)
    for (const n of getNeighbors(graph, nodeId)) {
      if (n.entity.type === 'holding' || n.entity.type === 'thesis') push(n.nodeId, n.entity)
    }
  } else if (entity.type === 'thesis' || entity.type === 'holding') {
    for (const n of getNeighbors(graph, nodeId)) {
      if (n.entity.type === 'theme') push(n.nodeId, n.entity)
    }
  }

  return out
}

// ─── Deviation from the task's literal exclusion instruction (documented) ──
//
// The instruction was: exclude the node itself AND its own vertical children
// from the horizontal "related themes" candidate list. Empirically, this
// dataset has ZERO theme<->theme edges anywhere in lib/data/seed.ts, so
// distance.ts's `connectedThemeIds()` treats every theme's own "connected
// theme set" as a strict singleton {itself}. Working through the algebra (and
// verified empirically against the live seed data): for ANY entity E with N
// directly-connected themes, semanticDistance(E, theme) <= 0.7 is true *only*
// for the themes already in E's own neighbor set (Jaccard = 1/N there, 0
// everywhere else) — i.e. the full "related candidates" set, before any
// exclusion, is always exactly E's own direct theme neighbors. Excluding a
// node's own vertical children (which, for holding/thesis nodes, *is* that
// same neighbor set) therefore leaves zero candidates for every node in the
// entire graph, making the horizontal axis permanently non-functional and
// failing the explicit acceptance bar ("at least one horizontal bridge
// visible and clickable"). To keep the feature real without touching
// lib/engine/distance.ts, this implementation excludes only the node's own id
// and its ancestor chain — not its vertical children. In practice this means
// a holding/thesis node's "Related themes" row is often a subset of (and
// sometimes identical to) its own vertical children just below it; a cleaner
// fix would extend the Distance Spec with a theme<->theme co-occurrence
// measure through shared holdings/theses, but that requires modifying
// Phase 0's engine files, which are off-limits for Phase 4. If future seed
// data adds real theme<->theme edges, non-duplicate bridges will naturally
// start appearing alongside these.
function getRelatedThemes(
  nodeId: string,
  graph: EngineGraph,
  excludeIds: Set<string>,
): Array<{ theme: Theme; distance: number }> {
  const out: Array<{ theme: Theme; distance: number }> = []
  for (const t of allThemes) {
    if (t.id === nodeId || excludeIds.has(t.id)) continue
    const distance = semanticDistance(nodeId, t.id, graph)
    if (distance <= RELATED_THEME_MAX_DISTANCE) out.push({ theme: t, distance })
  }
  return out.sort((a, b) => a.distance - b.distance)
}

function capTrail(ids: string[]): string[] {
  return ids.slice(-MAX_TRAIL)
}

// ─── Related-themes chip row ────────────────────────────────────────────────

function RelatedThemesRow({
  nodeId, graph, ancestorIds, buildBridgeHref,
}: {
  nodeId: string
  graph: EngineGraph
  ancestorIds: Set<string>
  buildBridgeHref: (targetId: string) => string
}) {
  // ancestorIds already includes nodeId itself (see call sites) — own vertical
  // children are deliberately NOT excluded here; see the documented deviation
  // above getRelatedThemes().
  const related = useMemo(() => getRelatedThemes(nodeId, graph, ancestorIds), [nodeId, graph, ancestorIds])

  if (related.length === 0) return null

  return (
    <div className="tt-related-row">
      <span className="tt-related-label">Related themes →</span>
      <div className="tt-related-chips">
        {related.map(({ theme }) => (
          <Link key={theme.id} href={buildBridgeHref(theme.id)} className="tt-related-chip">
            {theme.label}
          </Link>
        ))}
      </div>
    </div>
  )
}

// ─── One tree row (recursive) ───────────────────────────────────────────────

function ThreadChildRow({
  entity, graph, metrics, depth, ancestorIds, buildBridgeHref,
}: {
  entity: GraphEntity
  graph: EngineGraph
  metrics: GraphMetrics
  depth: number
  ancestorIds: Set<string>
  buildBridgeHref: (targetId: string) => string
}) {
  const [expanded, setExpanded] = useState(false)

  const history = entity.type === 'theme' ? (themeConsensusHistory[entity.id] ?? []) : []
  const momentum = entity.type === 'theme' ? classifyMomentum(history, entity.status) : null

  const childAncestorIds = useMemo(() => new Set<string>([...ancestorIds, entity.id]), [ancestorIds, entity.id])
  const children = useMemo(
    () => (expanded ? getVerticalChildren(entity.id, graph, childAncestorIds) : []),
    [expanded, entity.id, graph, childAncestorIds],
  )

  return (
    <div className="tt-node" style={{ paddingLeft: depth * 20 }}>
      <button
        type="button"
        className="tt-node-row"
        onClick={() => setExpanded(x => !x)}
        aria-expanded={expanded}
      >
        <span className={`tt-node-caret${expanded ? ' open' : ''}`}>▸</span>
        <span className="tt-node-type-tag">{TYPE_TAG[entity.type]}</span>
        <span className="tt-node-label">{labelFor(entity)}</span>
        {momentum && <span className={`tt-momentum-badge tt-momentum-${momentum}`}>{momentum}</span>}
      </button>

      {expanded && (
        <div className="tt-node-body">
          <RelatedThemesRow
            nodeId={entity.id}
            graph={graph}
            ancestorIds={childAncestorIds}
            buildBridgeHref={buildBridgeHref}
          />
          {children.length === 0 ? (
            <div className="tt-node-empty" style={{ paddingLeft: (depth + 1) * 20 }}>
              No deeper connections from here.
            </div>
          ) : (
            children.map(child => (
              <ThreadChildRow
                key={child.id}
                entity={child}
                graph={graph}
                metrics={metrics}
                depth={depth + 1}
                ancestorIds={childAncestorIds}
                buildBridgeHref={buildBridgeHref}
              />
            ))
          )}
        </div>
      )}
    </div>
  )
}

// ─── Breadcrumb trail ───────────────────────────────────────────────────────

function Breadcrumb({ trail, rootId, graph }: { trail: string[]; rootId: string; graph: EngineGraph }) {
  // Drop stale/unknown ids defensively — a demo app never hard-errors on a
  // malformed query param, it just quietly shows what it can resolve.
  const resolved = trail.filter(id => graph.nodes.get(id))
  const full = [...resolved, rootId]
  if (full.length <= 1) return null

  return (
    <div className="tt-breadcrumb">
      {full.map((id, i) => {
        const entity = graph.nodes.get(id)
        const isLast = i === full.length - 1
        const label = entity ? labelFor(entity) : id
        return (
          <span key={`${id}-${i}`} className="tt-breadcrumb-item">
            {isLast ? (
              <span className="tt-breadcrumb-current">{label}</span>
            ) : (
              <Link href={`/threads/${id}?trail=${resolved.slice(0, i).join(',')}`} className="tt-breadcrumb-link">
                {label}
              </Link>
            )}
            {!isLast && <span className="tt-breadcrumb-sep">›</span>}
          </span>
        )
      })}
    </div>
  )
}

// ─── Root ───────────────────────────────────────────────────────────────────

export default function ThreadTree({ rootId, trail }: Props) {
  const graph = useMemo(() => buildGraph(), [])
  const metrics = useMemo(() => computeMetrics(graph, thesisValidationSignals), [graph])
  const [evidenceOpen, setEvidenceOpen] = useState(false)

  const rootEntity = graph.nodes.get(rootId)

  const buildBridgeHref = useMemo(() => {
    return (targetId: string) => {
      const newTrail = capTrail([...trail.filter(id => graph.nodes.get(id)), rootId])
      return `/threads/${targetId}?trail=${newTrail.join(',')}`
    }
  }, [trail, rootId, graph])

  const rootAncestorIds = useMemo(() => new Set<string>([rootId]), [rootId])
  const rootChildren = useMemo(
    () => (rootEntity ? getVerticalChildren(rootId, graph, rootAncestorIds) : []),
    [rootEntity, rootId, graph, rootAncestorIds],
  )

  if (!rootEntity) return null // page.tsx already guards this; defensive no-op

  const rootHistory = rootEntity.type === 'theme' ? (themeConsensusHistory[rootEntity.id] ?? []) : []
  const rootMomentum = rootEntity.type === 'theme' ? classifyMomentum(rootHistory, rootEntity.status) : null

  return (
    <div className="threads-body">
      <div className="threads-column">
        <Breadcrumb trail={trail} rootId={rootId} graph={graph} />

        <div className="tt-root-card">
          <div className="tt-root-top">
            <span className="tt-node-type-tag">{TYPE_TAG[rootEntity.type]}</span>
            {rootMomentum && <span className={`tt-momentum-badge tt-momentum-${rootMomentum}`}>{rootMomentum}</span>}
          </div>
          <div className="tt-root-label">{labelFor(rootEntity)}</div>

          <button
            type="button"
            className="tt-root-evidence-toggle"
            onClick={() => setEvidenceOpen(x => !x)}
            aria-expanded={evidenceOpen}
          >
            {evidenceOpen ? '▾ Hide evidence' : '▸ Open evidence'}
          </button>
          {evidenceOpen && (rootEntity.type === 'theme' || rootEntity.type === 'thesis' || rootEntity.type === 'holding') && (
            <div className="tt-root-evidence">
              <EvidenceDrilldown entityId={rootId} graph={graph} metrics={metrics} />
            </div>
          )}

          <RelatedThemesRow
            nodeId={rootId}
            graph={graph}
            ancestorIds={rootAncestorIds}
            buildBridgeHref={buildBridgeHref}
          />
        </div>

        <div className="tt-tree">
          {rootChildren.length === 0 ? (
            <div className="tt-node-empty">No deeper connections from here.</div>
          ) : (
            rootChildren.map(child => (
              <ThreadChildRow
                key={child.id}
                entity={child}
                graph={graph}
                metrics={metrics}
                depth={0}
                ancestorIds={rootAncestorIds}
                buildBridgeHref={buildBridgeHref}
              />
            ))
          )}
        </div>
      </div>
    </div>
  )
}
