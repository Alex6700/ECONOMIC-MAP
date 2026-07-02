import TopStrip from '@/components/TopStrip'
import SignalPanel from '@/components/SignalPanel'
import SoWhatPanel from '@/components/SoWhatPanel'
import MapWrapper from '@/components/MapWrapper'
import HoldingsStrip from '@/components/HoldingsStrip'

export default function Home() {
  return (
    <div className="app-shell">
      <TopStrip />
      <div className="map-area">
        <SignalPanel />
        <div className="map-canvas-area">
          <MapWrapper />
          <HoldingsStrip />
        </div>
        <SoWhatPanel />
      </div>
    </div>
  )
}
