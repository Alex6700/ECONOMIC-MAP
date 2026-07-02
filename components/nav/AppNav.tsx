'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function AppNav() {
  const pathname = usePathname()

  const tabs = [
    { href: '/briefing', label: 'Briefing' },
    { href: '/theses',   label: 'Theses'   },
    { href: '/map',      label: 'Map'       },
  ]

  return (
    <nav className="app-nav">
      <div className="app-nav-tabs">
        {tabs.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className={`app-nav-tab${pathname === href || pathname.startsWith(href + '/') ? ' active' : ''}`}
          >
            {label}
          </Link>
        ))}
      </div>
      <div className="app-nav-right">
        <Link href="/orbit" className="app-nav-orbit-link">
          Orbit v0
        </Link>
      </div>
    </nav>
  )
}
