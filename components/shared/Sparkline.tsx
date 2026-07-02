interface Props {
  values: number[]
  width?: number
  height?: number
  color?: string
  strokeWidth?: number
}

export default function Sparkline({ values, width = 44, height = 14, color = '#60a5fa', strokeWidth = 1.5 }: Props) {
  if (values.length < 2) return null

  const minV = Math.min(...values)
  const maxV = Math.max(...values)
  const range = maxV - minV || 1

  const pad = 1
  const w = width - pad * 2
  const h = height - pad * 2

  const points = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * w
    const y = pad + h - ((v - minV) / range) * h
    return `${x},${y}`
  })

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="sparkline-svg"
    >
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
