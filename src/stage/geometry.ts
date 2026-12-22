import { instrumentInfo, type InstrumentId } from '@/audio/instruments'
import type { SectionId } from '@/orchestra/sections'

/**
 * The orchestra as concentric arcs around the podium — the one drawing the whole app is built on. Angles are degrees with −180 at
 * the conductor's left, −90 straight ahead and 0 at the right; radii are 0–1. Schematic: seating varies between orchestras.
 */
export interface Seat { id: InstrumentId; section: SectionId; r0: number; r1: number; a0: number; a1: number }

const seat = (id: InstrumentId, r0: number, r1: number, a0: number, a1: number): Seat => ({ id, section: instrumentInfo(id).section, r0, r1, a0, a1 })
export const SEATS: readonly Seat[] = [
  seat('violins', 0.2, 0.45, -177, -131),
  seat('violins2', 0.2, 0.45, -129, -93),
  seat('violas', 0.2, 0.45, -91, -57),
  seat('cellos', 0.2, 0.45, -55, -3),
  seat('basses', 0.47, 0.62, -37, -3),
  seat('flutes', 0.47, 0.62, -143, -118),
  seat('oboes', 0.47, 0.62, -116, -91),
  seat('clarinets', 0.47, 0.62, -89, -65),
  seat('bassoons', 0.47, 0.62, -63, -39),
  seat('horns', 0.64, 0.79, -152, -119),
  seat('trumpets', 0.64, 0.79, -117, -90),
  seat('trombones', 0.64, 0.79, -88, -61),
  seat('tuba', 0.64, 0.79, -59, -43),
  seat('timpani', 0.81, 0.95, -134, -104),
  seat('bassDrum', 0.81, 0.95, -102, -87),
  seat('snareDrum', 0.81, 0.95, -85, -73),
  seat('cymbals', 0.81, 0.95, -71, -60),
  seat('triangle', 0.81, 0.95, -58, -50),
]
export const seatOf = (id: InstrumentId): Seat | undefined => SEATS.find((s) => s.id === id)

export const RAD = Math.PI / 180
const f = (n: number) => Math.round(n * 100) / 100
/** SVG path of an arc segment around (0,0), radii multiplied by `k`. */
export function arcPath(r0: number, r1: number, a0: number, a1: number, k = 100): string {
  const p = (r: number, a: number) => `${f(r * k * Math.cos(a * RAD))} ${f(r * k * Math.sin(a * RAD))}`
  const big = a1 - a0 > 180 ? 1 : 0
  return `M${p(r1, a0)}A${f(r1 * k)} ${f(r1 * k)} 0 ${big} 1 ${p(r1, a1)}L${p(r0, a1)}A${f(r0 * k)} ${f(r0 * k)} 0 ${big} 0 ${p(r0, a0)}Z`
}

/** The seat under a point given in stage units (podium at 0,0, y pointing down), or null. */
export function seatAt(x: number, y: number): Seat | null {
  const r = Math.hypot(x, y)
  const a = Math.atan2(y, x) / RAD
  return SEATS.find((s) => r >= s.r0 && r <= s.r1 && a >= s.a0 && a <= s.a1) ?? null
}

/** Part of the seat a note lights up: low notes to the left, high to the right, so a melody can be seen moving across its players. */
export function noteCell(s: Seat, midi: number, lo: number, hi: number): [number, number] {
  const span = s.a1 - s.a0
  const w = Math.min(span, Math.max(7, span / 5))
  const t = hi > lo ? Math.max(0, Math.min(1, (midi - lo) / (hi - lo))) : 0.5
  const a = s.a0 + t * (span - w)
  return [a, a + w]
}
