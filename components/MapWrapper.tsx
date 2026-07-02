'use client'

import dynamic from 'next/dynamic'

const EconomicMap = dynamic(() => import('@/components/EconomicMap'), {
  ssr: false,
  loading: () => (
    <div className="map-loading">
      <div className="loading-pulse">◈</div>
      <span>Building the economic web…</span>
    </div>
  ),
})

export default function MapWrapper() {
  return <EconomicMap />
}
