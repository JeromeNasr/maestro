import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { Router, useLocation, ScrollManager } from '@/lib/router'
import { Landing } from '@/pages/Landing'
import { NotFound } from '@/pages/NotFound'
import { Layout } from './Layout'
import { PageLoading, PageError } from './RouteFallbacks'

/** Each page is its own download; `load` is also called when a link is pointed at, so the page is usually ready on click. */
const page = (load: () => Promise<ComponentType>) => {
  let once: Promise<{ default: ComponentType }> | null = null
  const get = () => {
    once ??= load().then((c) => ({ default: c }))
    once.catch(() => { once = null }) // a failed download can be tried again
    return once
  }
  return { Page: lazy(get), preload: () => void get().catch(() => undefined) }
}

const PAGES: Record<string, ReturnType<typeof page>> = {
  '/library': page(async () => (await import('@/pages/Library')).Library),
  '/studio': page(async () => (await import('@/pages/Studio')).Studio),
  '/air': page(async () => (await import('@/pages/Air')).Air),
  '/academy': page(async () => (await import('@/pages/Academy')).Academy),
  '/orchestra': page(async () => (await import('@/pages/Orchestra')).Orchestra),
  '/analytics': page(async () => (await import('@/pages/Analytics')).Analytics),
}
const preload = (path: string) => PAGES[path]?.preload()

class ErrorBoundary extends Component<{ children: ReactNode; at: string }, { error: unknown; at: string }> {
  state = { error: null as unknown, at: this.props.at }
  static getDerivedStateFromError(error: unknown) {
    return { error }
  }
  static getDerivedStateFromProps(p: { at: string }, s: { error: unknown; at: string }) {
    return p.at !== s.at ? { error: null, at: p.at } : null // leaving the broken page clears the message
  }
  render() {
    return this.state.error ? <PageError error={this.state.error} /> : this.props.children
  }
}

function CurrentPage() {
  const { pathname } = useLocation()
  const Page = pathname === '/' ? Landing : (PAGES[pathname]?.Page ?? NotFound)
  return (
    <ErrorBoundary at={pathname}>
      <Suspense fallback={<PageLoading />}>
        <Page key={pathname} />
        <ScrollManager />
      </Suspense>
    </ErrorBoundary>
  )
}

/** `initialPath` is for tests: it keeps the address in memory. */
export function App({ initialPath }: { initialPath?: string } = {}) {
  return (
    <Router initialPath={initialPath}>
      <Layout preload={preload}>
        <CurrentPage />
      </Layout>
    </Router>
  )
}
