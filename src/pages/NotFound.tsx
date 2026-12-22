import { Link } from '@/lib/router'

export function NotFound() {
  return (
    <section className="mx-auto max-w-2xl px-4 py-28">
      <h1 className="mt-3 text-5xl">Out of tempo</h1>
      <p className="mt-4 text-ivory-dim">There is no page at this address.</p>
      <Link to="/" className="btn btn-gold mt-8">Back to the start</Link>
    </section>
  )
}
