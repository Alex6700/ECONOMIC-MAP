import type { QuarterPoint } from '@/lib/data/history'

interface Props {
  history: QuarterPoint[]
  width?: number
  height?: number
  color?: string
}

function quarterLabel(p: QuarterPoint): string {
  return `Q${p.fq}'${String(p.fy).slice(2)}`
}

export default function EvidenceTrend({ history, width = 220, height = 48, color = '#34d399' }: Props) {
  if (history.length < 2) return null

  const padLeft = 4
  const padRight = 4
  const padTop = 8
  const padBottom = 16
  const w = width - padLeft - padRight
  const h = height - padTop - padBottom

  const values = history.map(p => p.value)
  const minV = Math.min(...values)
  const maxV = Math.max(...values)
  const range = maxV - minV || 0.01

  const toX = (i: number) => padLeft + (i / (history.length - 1)) * w
  const toY = (v: number) => padTop + h - ((v - minV) / range) * h

  const points = history.map((p, i) => `${toX(i)},${toY(p.value)}`).join(' ')

  // Label indices: first, last, and every 2nd
  const labelIndices = new Set<number>([0, history.length - 1])
  for (let i = 1; i < history.length - 1; i += 2) labelIndices.add(i)

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="evidence-trend-svg"
    >
      {/* Polyline */}
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeOpacity={0.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Dots on each quarter */}
      {history.map((p, i) => {
        const isLast = i === history.length - 1
        return (
          <circle
            key={i}
            cx={toX(i)}
            cy={toY(p.value)}
            r={isLast ? 3 : 2}
            fill={isLast ? color : '#0b0b1e'}
            stroke={color}
            strokeWidth={isLast ? 0 : 1.2}
            opacity={isLast ? 1 : 0.7}
          />
        )
      })}

      {/* Quarter labels */}
      {history.map((p, i) => {
        if (!labelIndices.has(i)) return null
        return (
          <text
            key={i}
            x={toX(i)}
            y={height - 2}
            textAnchor="middle"
            fontSize="9"
            fill="#475569"
            style={{ fontFamily: 'var(--font-inter, Inter, sans-serif)', userSelect: 'none' }}
          >
            {quarterLabel(p)}
          </text>
        )
      })}
    </svg>
  )
}
