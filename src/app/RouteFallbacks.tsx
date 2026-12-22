import { Link } from '@/lib/router'

/** Shown while a page's code is fetched on a first visit. */
export function PageLoading() {
  return <div role="status" className="flex min-h-[60vh] items-center justify-center text-ivory-dim">Tuning up…</div>
}

/** A clear message and a way back, instead of a blank screen or a stack trace. */
export function PageError({ error }: { error: unknown }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-start justify-center gap-4 px-4">
      <h1 className="text-4xl">That page could not be shown</h1>
      <p role="alert" className="text-ivory-dim">{error instanceof Error ? error.message : 'Something went wrong.'}</p>
      <p className="text-sm text-ivory-mute">Your camera and audio are released whenever a page closes. Reloading is safe: your saved sessions and Academy progress are kept in this browser.</p>
      <div className="flex gap-3">
        <button className="btn btn-gold" onClick={() => window.location.reload()}>Reload</button>
        <Link to="/" className="btn btn-ghost">Back to the start</Link>
      </div>
    </div>
  )
}
