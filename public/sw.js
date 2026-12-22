/* MAESTRO service worker: lets the app open offline after the first visit.
 *   • pages (navigations): network first, the cached app shell when offline
 *   • built files (/assets, /fonts, /midi, /mediapipe, /models) and the sample manifest: network first, cached copy when offline
 *     (built files have content-hashed names, so a cached copy never goes stale in a harmful way)
 *   • the recorded-orchestra .ogg files are NOT handled here: the app keeps them in its own versioned cache
 *   • everything else (other origins, non-GET, camera, etc.) is left alone — this worker never sees video and sends nothing anywhere
 */
const CACHE = 'maestro-app-v2'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/fonts/anybody.woff2', '/fonts/familjen-grotesk.woff2']
const CACHED_PATHS = /^\/(assets\/|precache\.json$|midi\/|fonts\/|mediapipe\/|models\/|samples\/manifest\.json$|manifest\.webmanifest$|favicon\.svg$|icon-)/

async function precache() {
  const cache = await caches.open(CACHE)
  await cache.addAll(SHELL).catch(() => undefined)
  // every built file, so pages that were never opened still work offline (the list is written at build time)
  try {
    const res = await fetch('/precache.json', { cache: 'no-cache' })
    if (res.ok) await cache.addAll(await res.json())
  } catch (err) {
    /* no list (dev server) or offline: files are cached as they are used */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('maestro-app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE)
  try {
    const res = await fetch(request)
    if (res && res.ok) cache.put(request, res.clone()).catch(() => undefined)
    return res
  } catch (err) {
    // by URL and ignoring Vary: the stored copy was fetched as a plain GET, the page's request carries other headers
    const hit = (await cache.match(request.url, { ignoreVary: true })) || (fallbackUrl ? await cache.match(fallbackUrl, { ignoreVary: true }) : undefined)
    if (hit) return hit
    throw err
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, '/index.html'))
  } else if (CACHED_PATHS.test(url.pathname)) {
    event.respondWith(networkFirst(req))
  }
})
