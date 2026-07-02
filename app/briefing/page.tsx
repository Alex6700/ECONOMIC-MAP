import TopStrip from '@/components/TopStrip'
import AppNav from '@/components/nav/AppNav'

export default function BriefingPage() {
  return (
    <div className="app-shell">
      <TopStrip />
      <AppNav />
      <div className="briefing-body">
        <p style={{ color: 'var(--text-muted)', padding: '40px 20px', fontSize: 13 }}>
          Briefing — coming soon
        </p>
      </div>
    </div>
  )
}
