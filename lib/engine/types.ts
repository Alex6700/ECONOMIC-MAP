export type NodeType = 'holding' | 'theme' | 'thesis' | 'voice' | 'cluster'

export type DistanceAxis =
  | 'valuechain'
  | 'semantic'
  | 'geographic'
  | 'sector'
  | 'macro'

export type EdgeKind =
  | 'SUPPORTS'
  | 'REFUTES'
  | 'IMPACTS'
  | 'EXPOSED_TO'
  | 'RELATES_TO'
  | 'CHILD_OF'

export type Direction = 'bullish' | 'bearish' | 'neutral'
export type ThemeStatus = 'forming' | 'building' | 'established' | 'fading'
export type ThesisStatus = 'validated' | 'challenged' | 'neutral'
export type TradeDirection = 'long' | 'short'
export type ValidationStatus = 'validated' | 'challenged' | 'neutral'

// ─── Entity types ────────────────────────────────────────────────────────────

// Corresponds to: Voice/Claim extracted by ExtractionRun (kind='claim_extraction')
export interface Voice {
  id: string
  type: 'voice'
  speaker: string
  role: string
  company: string
  sourceType: 'earnings_call' | 'conference' | 'filing'
  ts: string           // ISO date of source event
  fiscalYear: number   // fiscal year of the source (ExtractionRun period)
  fiscalQuarter: number
  quote: string
  claims: string[]
  direction: Direction
  confidence: number
  impact: number
  avatarInitials: string
  avatarColor: string
}

// Corresponds to: Theme + current ThemeMetricSnapshot (is_current = true)
export interface Theme {
  id: string
  type: 'theme'
  label: string
  parentId: string | null
  level: number
  kind: 'cluster' | 'subcluster' | 'leaf'
  formedOn: string
  status: ThemeStatus
  impact: number
  description: string
  // ── ThemeMetricSnapshot fields (current quarter) ─────────────────────────
  fiscalYear: number
  fiscalQuarter: number
  consensusShift: number       // signed delta — positive = gaining consensus
  breadthIndustries: number    // # industries where this is primary signal
  breadthTotalSectors: number
  conflictScore: number        // 0–100; high = contradicting voices in evidence
  intersectionCount: number    // # theme intersections this quarter
  companyCount: number         // # companies mentioning this theme
}

// Corresponds to: UserThesis + current ThesisValidationSnapshot (is_current = true)
// Replaces the old Belief type.
export interface Thesis {
  id: string
  type: 'thesis'
  title: string                // UserThesis.title
  themeIds: string[]           // via ThesisTheme join table
  direction: TradeDirection    // long | short
  conviction: number           // 0–1 (UserThesis.conviction)
  impact: number               // = conviction, kept for graph sizing compatibility
  status: ThesisStatus         // from latest ThesisValidationSnapshot
  description: string
  // ── ThesisValidationSnapshot fields (current quarter) ────────────────────
  fiscalYear: number
  fiscalQuarter: number
}

// Corresponds to: Holding (portfolio position) + Company lookup
export interface Instrument {
  id: string
  type: 'holding'
  ticker: string
  name: string
  instrumentType: 'stock' | 'etf' | 'commodity' | 'index'
  sector: string
  geography: string
  impact: number
  inPortfolio: boolean
  marketCap?: number       // billions USD — log-scale node sizing
  shares?: number          // Holding.shares
  avgCost?: number         // Holding.avg_cost
  asOfDate?: string        // Holding.as_of_date
  thesis?: string          // free-text thesis note
  geoExposure?: string[]   // countries with material exposure
}

export type GraphEntity = Voice | Theme | Thesis | Instrument

// ─── Edge types ──────────────────────────────────────────────────────────────

export interface GraphEdge {
  id: string
  source: string
  target: string
  kind: EdgeKind
  axis: DistanceAxis
  strength: number      // 0–1
  confident: boolean    // true = solid line, false = dashed
  sign: 'positive' | 'negative' | 'neutral'
  mechanismText: string // "because…" — mandatory
}

// ─── Graph store types ────────────────────────────────────────────────────────

export interface EngineGraph {
  nodes: Map<string, GraphEntity>
  edges: GraphEdge[]
  edgesBySource: Map<string, GraphEdge[]>
  edgesByTarget: Map<string, GraphEdge[]>
}

// ─── Thesis validation signal ─────────────────────────────────────────────────
// Corresponds to: ThesisValidationSnapshot — one per thesis per fiscal quarter.
// Drives the SignalPanel: "your thesis X was validated/challenged this quarter by these themes."

export interface ChainStep {
  node: string
  label: string
  type: 'voice' | 'theme' | 'holding' | 'thesis'
}

export interface AffectedHolding {
  id: string
  ticker: string
  direction: 'up' | 'down' | 'watch'
}

export interface ThesisValidationSignal {
  thesisId: string                 // references Thesis.id
  headline: string
  status: ValidationStatus         // validated | challenged | neutral
  mechanism: string
  summary: string
  chain: ChainStep[]
  affectedHoldings: AffectedHolding[]
  fiscalYear: number
  fiscalQuarter: number
  date: string                     // computed_at ISO date
}

// ─── Render types (what react-force-graph consumes) ──────────────────────────

export interface RenderNode {
  id: string
  label: string
  type: NodeType
  impact: number
  x?: number
  y?: number
  entity: GraphEntity
}

export interface RenderLink {
  source: string
  target: string
  strength: number
  confident: boolean
  axis: DistanceAxis
  mechanismText: string
  sign: 'positive' | 'negative' | 'neutral'
  // 'affinity' = synthetic holding-holding Jaccard edge; absent = normal relationship edge
  kind?: 'affinity'
}

export interface RenderGraph {
  nodes: RenderNode[]
  links: RenderLink[]
}
