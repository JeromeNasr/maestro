import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from 'react'

/**
 * The whole router: six flat pages need links, a current path, back/forward and scroll restoration, and nothing else. (A general
 * router was the largest thing in the first download after React itself.)
 */
export interface Location { pathname: string; hash: string; key: string; pop: boolean }
interface RouterValue { location: Location; navigate: (to: string) => void; /** scroll position of each history entry */ saved: Map<string, number> }

const Ctx = createContext<RouterValue | null>(null)
const clean = (p: string) => p.toLowerCase().replace(/\/(index\.html)?$/, '').replace(/\/+$/, '') || '/'
/** What a `#…` points at, or null (an address can be damaged on its way here). */
const pointedAt = (hash: string) => {
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)))
  } catch {
    return null
  }
}
const newKey = () => Math.random().toString(36).slice(2, 9)
const split = (to: string) => {
  const [path, hash] = to.split('#')
  return { pathname: clean(path.split('?')[0] || '/'), hash: hash ? `#${hash}` : '' }
}

/** `initialPath` keeps the location in memory (tests); otherwise it is the browser's address bar. */
export function Router({ children, initialPath }: { children: ReactNode; initialPath?: string }) {
  const memory = initialPath !== undefined
  const [location, setLocation] = useState<Location>(() => (memory ? { ...split(initialPath), key: 'first', pop: false } : { pathname: clean(window.location.pathname), hash: window.location.hash, key: window.history.state?.key ?? 'first', pop: true }))
  const [saved] = useState(() => new Map<string, number>())
  const at = useRef(location.key)

  const navigate = useCallback(
    (to: string) => {
      const key = newKey()
      const next = { ...split(to), key, pop: false }
      if (!memory) {
        saved.set(at.current, window.scrollY)
        window.history.pushState({ key }, '', to)
      }
      at.current = key
      // the page being left stays on screen until the next one's code has arrived, so there is no blank flash
      startTransition(() => setLocation(next))
    },
    [memory, saved],
  )

  useEffect(() => {
    if (memory) return
    window.history.scrollRestoration = 'manual'
    const onPop = () => {
      saved.set(at.current, window.scrollY)
      const key = window.history.state?.key ?? 'first'
      at.current = key
      startTransition(() => setLocation({ pathname: clean(window.location.pathname), hash: window.location.hash, key, pop: true }))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [memory, saved])

  const value = useMemo(() => ({ location, navigate, saved }), [location, navigate, saved])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

const useRouter = () => {
  const r = useContext(Ctx)
  if (!r) throw new Error('Router is missing')
  return r
}
export const useLocation = () => useRouter().location
export const useNavigate = () => useRouter().navigate

/** Put this inside the page area: once the new page is on screen it scrolls to the hash, the remembered place, or the top. */
export function ScrollManager() {
  const { location, saved } = useRouter()
  useLayoutEffect(() => {
    const target = location.hash ? pointedAt(location.hash) : null
    if (target) target.scrollIntoView?.()
    else window.scrollTo(0, location.pop ? (saved.get(location.key) ?? 0) : 0)
  }, [location, saved])
  return null
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'className'> & { to: string; className?: string | ((s: { isActive: boolean }) => string) }

/** An ordinary link that swaps the page without a reload. Modified clicks (new tab, download…) are left to the browser. */
export function Link({ to, className, onClick, ...rest }: LinkProps) {
  const { location, navigate } = useRouter()
  const isActive = location.pathname === split(to).pathname
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target === '_blank') return
    e.preventDefault()
    navigate(to)
  }
  return <a href={to} onClick={click} className={typeof className === 'function' ? className({ isActive }) : className} {...rest} />
}

export function NavLink(props: LinkProps) {
  const { location } = useRouter()
  return <Link {...props} aria-current={location.pathname === split(props.to).pathname ? 'page' : undefined} />
}
