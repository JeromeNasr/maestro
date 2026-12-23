import { useEffect, useState, type ReactNode } from 'react'
import { Logo } from '@/components/ui/Logo'
import { perfMode, perfSetting, type PerfSetting } from '@/lib/perf'
import { Link, NavLink, useLocation } from '@/lib/router'
import { useStore } from '@/lib/store'

const NAV = [
  { to: '/studio', label: 'Studio' },
  { to: '/air', label: 'Air' },
  { to: '/library', label: 'Library' },
  { to: '/academy', label: 'Academy' },
  { to: '/orchestra', label: 'Orchestra' },
  { to: '/analytics', label: 'Analytics' },
]

const TITLES: Record<string, string> = {
  '/': 'Conduct Your Own Orchestra',
  '/library': 'Library',
  '/studio': 'Conducting Studio',
  '/air': 'Play the Air',
  '/academy': 'Conducting Academy',
  '/orchestra': 'The Orchestra',
  '/analytics': 'Analytics',
}

const linkClass = ({ isActive }: { isActive: boolean }) => `rounded-full px-3.5 py-1.5 text-[.95rem] font-medium transition-colors ${isActive ? 'bg-ivory text-ink-950' : 'text-ivory hover:bg-ink-700'}`

export function Layout({ children, preload }: { children: ReactNode; preload?: (path: string) => void }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const mode = useStore(perfMode)
  useEffect(() => {
    document.documentElement.dataset.perf = mode
  }, [mode])
  useEffect(() => {
    const t = TITLES[pathname]
    document.title = t ? `${t} — MAESTRO` : 'Page not found — MAESTRO'
  }, [pathname])
  const links = (after?: () => void) => NAV.map((n) => <NavLink key={n.to} to={n.to} className={linkClass} onClick={after} onPointerEnter={() => preload?.(n.to)} onFocus={() => preload?.(n.to)}>{n.label}</NavLink>)
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-gold focus:px-4 focus:py-2 focus:text-ink-950">Skip to content</a>
      <header className="site relative z-40">
        <div className="mx-auto flex h-16 max-w-[90rem] items-center justify-between px-4 sm:px-8">
          <Link to="/" aria-label="MAESTRO home" onClick={() => setOpen(false)}><Logo /></Link>
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">{links()}</nav>
          <button className="btn btn-ghost !px-4 !py-2 md:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)}>{open ? 'Close' : 'Menu'}</button>
        </div>
        {open && <nav id="mobile-nav" aria-label="Mobile" className="absolute inset-x-0 top-full flex flex-col items-start gap-1 bg-ink-900 px-4 py-4 md:hidden">{links(() => setOpen(false))}</nav>}
      </header>
      <main id="main" className="flex-1">{children}</main>
      {pathname !== '/studio' && <Footer />}
    </div>
  )
}

function Footer() {
  return (
    <footer className="bg-ink-900">
      <div className="mx-auto flex max-w-[90rem] flex-wrap items-start justify-between gap-x-16 gap-y-8 px-4 py-10 text-sm text-ivory-dim sm:px-8">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-3">A university computer-engineering project. Camera pictures are read in your browser and never uploaded; there is no server.</p>
        </div>
        <PerfSelector />
      </div>
    </footer>
  )
}

const PERF_LABEL: Record<PerfSetting, string> = { auto: 'Auto', full: 'Full', lite: 'Lite' }
/** Also shown in the Studio, where it matters most. */
export function PerfSelector() {
  const setting = useStore(perfSetting)
  const mode = useStore(perfMode)
  return (
    <div className="max-w-xs text-sm text-ivory-dim">
      <div className="flex items-center gap-3">
        <span className="font-semibold text-ivory">Performance</span>
        <div role="radiogroup" aria-label="Performance mode" className="inline-flex overflow-hidden rounded-full bg-ink-700">
          {(['auto', 'full', 'lite'] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={setting === v} onClick={() => perfSetting.set(v)} className={`px-3.5 py-1.5 font-medium ${setting === v ? 'bg-ivory text-ink-950' : 'text-ivory hover:bg-ink-600'}`}>{PERF_LABEL[v]}</button>
          ))}
        </div>
      </div>
      <p className="mt-2">Now {mode === 'lite' ? 'Lite: a smaller camera picture, lighter sound and calmer drawing' : 'Full'}. Choose Lite on a slow laptop.</p>
    </div>
  )
}
