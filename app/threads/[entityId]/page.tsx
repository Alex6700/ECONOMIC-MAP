// ─── Threads route (V2_SPEC.md §5.3) ──────────────────────────────────────
//
// Server component wrapper. Resolves `entityId` against the graph; if it
// doesn't exist (or resolves to a `voice`, which Threads never roots on —
// voices are terminal evidence, not tree roots), renders an inline error
// banner with a link back to `/map` instead of a hard 404 (demo app, per
// spec §5.3). Otherwise delegates all rendering to the client component
// `ThreadTree`, which independently builds its own graph/metrics — the
// `EngineGraph` object contains `Map`s and can't cross the server/client
// boundary as a prop, so only serializable primitives (`entityId`, `trail`)
// are passed down.
//
// The `?trail=` query param is a comma-separated list of previously-visited
// entity ids, accumulated by ThreadTree's horizontal "Related themes" links
// (see §5.2) — this is how the breadcrumb trail survives a real route
// navigation without a client-side store. Unknown/stale ids in the trail are
// silently dropped by ThreadTree rather than erroring.

import Link from 'next/link'
import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'
import ThreadTree from '@/components/threads/ThreadTree'
import { buildGraph } from '@/lib/engine/graph'

interface PageProps {
  params: Promise<{ entityId: string }>
  searchParams: Promise<{ trail?: string }>
}

export default async function ThreadsPage({ params, searchParams }: PageProps) {
  const { entityId } = await params
  const { trail: trailParam } = await searchParams

  const graph = buildGraph()
  const entity = graph.nodes.get(entityId)

  if (!entity || entity.type === 'voice') {
    return (
      <div className="app-shell">
        <TopStrip />
        <AppNav />
        <div className="threads-error-wrap">
          <div className="threads-error-banner">
            <span className="threads-error-icon">⚠</span>
            <div>
              <div className="threads-error-title">No entity found for &ldquo;{entityId}&rdquo;</div>
              <p className="threads-error-text">
                This Threads link doesn&apos;t resolve to a theme, thesis, or holding in the current
                graph. It may be stale — try starting from the Map instead.
              </p>
              <Link href="/map" className="threads-error-link">← Back to Map</Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const trail = (trailParam ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)

  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <ThreadTree rootId={entityId} trail={trail} />
    </div>
  )
}
