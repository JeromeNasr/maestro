import { readFileSync } from 'node:fs'

type Handler = (e: unknown) => void
const src = readFileSync('public/sw.js', 'utf8')

/** Runs public/sw.js against a minimal fake worker scope with an in-memory cache and a scriptable network. */
function boot(online: boolean) {
  const handlers: Record<string, Handler> = {}
  const stores = new Map<string, Map<string, Response>>()
  const net: string[] = []
  const caches = {
    open: async (name: string) => {
      const m = stores.get(name) ?? new Map<string, Response>()
      stores.set(name, m)
      return {
        addAll: async (urls: string[]) => urls.forEach((u) => m.set(new URL(u, 'https://app.test').href, new Response('shell'))),
        put: async (r: Request, res: Response) => void m.set(r.url, res),
        match: async (r: Request | string, _opts?: unknown) => m.get(typeof r === 'string' ? new URL(r, 'https://app.test').href : r.url)?.clone(),
      }
    },
    keys: async () => [...stores.keys()],
    delete: async (k: string) => stores.delete(k),
  }
  const fetchFn = async (input: Request | string) => {
    const url = typeof input === 'string' ? new URL(input, 'https://app.test').href : input.url
    net.push(url)
    if (!online) throw new TypeError('offline')
    if (new URL(url).pathname === '/precache.json') return new Response(JSON.stringify(['/assets/index-abc.js', '/assets/Library-xyz.js']))
    return new Response(`net:${new URL(url).pathname}`)
  }
  const self = { location: { origin: 'https://app.test' }, addEventListener: (t: string, h: Handler) => (handlers[t] = h), skipWaiting: async () => {}, clients: { claim: async () => {} } }
  new Function('self', 'caches', 'fetch', src)(self, caches, fetchFn)
  const req = (path: string, init: { mode?: string; method?: string; origin?: string } = {}) => {
    const r = new Request(`${init.origin ?? 'https://app.test'}${path}`, { method: init.method ?? 'GET' })
    Object.defineProperty(r, 'mode', { value: init.mode ?? 'cors' })
    return r
  }
  const fire = async (r: Request) => {
    let p: Promise<Response> | undefined
    handlers.fetch({ request: r, respondWith: (x: Promise<Response>) => (p = x) })
    return p ? (await p).text() : null
  }
  return { handlers, stores, net, req, fire, caches }
}

describe('public/sw.js', () => {
  it('precaches the shell on install and drops old app caches on activate', async () => {
    const w = boot(true)
    await new Promise<void>((resolve) => w.handlers.install({ waitUntil: (p: Promise<unknown>) => void p.then(() => resolve()) }))
    const cached = [...w.stores.get('maestro-app-v2')!.keys()]
    expect(cached).toContain('https://app.test/index.html')
    expect(cached).toContain('https://app.test/assets/Library-xyz.js') // from the build's precache list
    await w.caches.open('maestro-app-v1')
    await w.caches.open('maestro-samples-abc') // the app's own sample cache must never be touched
    await new Promise<void>((resolve) => w.handlers.activate({ waitUntil: (p: Promise<unknown>) => void p.then(() => resolve()) }))
    expect([...w.stores.keys()].sort()).toEqual(['maestro-app-v2', 'maestro-samples-abc'])
  })
  it('serves pages and built files from the network, and from the cache when offline', async () => {
    const online = boot(true)
    expect(await online.fire(online.req('/library', { mode: 'navigate' }))).toBe('net:/library')
    expect(await online.fire(online.req('/assets/index-abc.js'))).toBe('net:/assets/index-abc.js')
    // same cache, now offline: copy the stores
    const off = boot(false)
    off.stores.set('maestro-app-v2', online.stores.get('maestro-app-v2')!)
    expect(await off.fire(off.req('/assets/index-abc.js'))).toBe('net:/assets/index-abc.js')
    off.stores.get('maestro-app-v2')!.set('https://app.test/index.html', new Response('shell'))
    expect(await off.fire(off.req('/studio', { mode: 'navigate' }))).toBe('shell') // any page falls back to the app shell
  })
  it('leaves everything else alone: other origins, POSTs, sample audio, unknown paths', async () => {
    const w = boot(true)
    expect(await w.fire(w.req('/x.js', { origin: 'https://cdn.jsdelivr.net' }))).toBeNull()
    expect(await w.fire(w.req('/assets/a.js', { method: 'POST' }))).toBeNull()
    expect(await w.fire(w.req('/samples/violins/55.ogg'))).toBeNull()
    expect(await w.fire(w.req('/api/anything'))).toBeNull()
    expect(w.net).toEqual([])
    expect(await w.fire(w.req('/samples/manifest.json'))).toBe('net:/samples/manifest.json') // only the manifest is handled
  })
})
