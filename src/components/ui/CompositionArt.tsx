import type { Composition } from '@/library/types'
import { FAMILY_COLOR, PAPER, VELVET_DEEP } from '@/lib/theme'
import { arcPath } from '@/stage/geometry'

const COLORS = Object.values(FAMILY_COLOR)
interface Arc { r0: number; r1: number; a0: number; a1: number; c: string }

/** Everything about the picture follows from the id, so a piece always looks the same. */
function compose(id: string): { turn: number; arcs: Arc[] } {
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h >>> 0) % 1000) / 1000
  }
  const turn = Math.floor(next() * 4) * 90
  const arcs = Array.from({ length: 5 }, (_, i) => {
    const r0 = 0.2 + i * 0.24
    const a0 = -180 + next() * 90
    return { r0, r1: r0 + 0.1 + next() * 0.12, a0, a1: a0 + 60 + next() * 170, c: COLORS[Math.floor(next() * 4)] }
  })
  return { turn, arcs }
}

/** A small poster for a piece: arcs around a podium. No image files. */
export function CompositionArt({ id, className = '' }: { id: Composition['id']; className?: string }) {
  const { turn, arcs } = compose(id)
  return (
    <svg viewBox="-70 -70 140 140" className={`h-full w-full ${className}`} aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <rect x="-70" y="-70" width="140" height="140" fill={VELVET_DEEP} />
      <g transform={`rotate(${turn}) translate(-14 22)`}>
        {arcs.map((a, i) => <path key={i} d={arcPath(a.r0, a.r1, a.a0, a.a1, 80)} fill={a.c} />)}
        <circle r="9" fill={PAPER} />
      </g>
    </svg>
  )
}
