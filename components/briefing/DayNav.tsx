'use client'

interface Props {
  dates: string[]
  selectedDay: string
  onSelectDay: (d: string) => void
  signalCountForDay: (d: string) => number
}

function formatDate(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z')
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

export default function DayNav({ dates, selectedDay, onSelectDay, signalCountForDay }: Props) {
  const idx = dates.indexOf(selectedDay)
  const hasPrev = idx < dates.length - 1   // older (prev in time = further in array for desc order)
  const hasNext = idx > 0                   // newer

  const count = signalCountForDay(selectedDay)

  return (
    <div className="day-nav">
      <div className="day-nav-left">
        <div className="day-nav-controls">
          <button
            className="day-nav-btn"
            disabled={!hasNext}
            onClick={() => onSelectDay(dates[idx - 1])}
            aria-label="Newer day"
          >
            ‹
          </button>
          <span className="day-nav-date">{formatDate(selectedDay)}</span>
          <button
            className="day-nav-btn"
            disabled={!hasPrev}
            onClick={() => onSelectDay(dates[idx + 1])}
            aria-label="Older day"
          >
            ›
          </button>
        </div>
        <span className="day-nav-subtitle">
          {count} signal{count !== 1 ? 's' : ''} from {Math.min(count + 2, 12)} earnings calls
        </span>
      </div>
    </div>
  )
}
