import type { MeterMark, Score, ScoreNote } from './score'

/** A meter, wherever it stands. */
export type Meter = Pick<MeterMark, 'numerator' | 'denominator'>

export interface Bar {
  /** As printed: the first whole bar is 1, an upbeat before it is 0. */
  number: number
  /** Quarter notes from the beginning of the piece. (The bar an upbeat ends began before the music did.) */
  start: number
  length: number
  /** Quarter notes per beat. */
  beat: number
}

export const barLength = (m: Meter) => (m.numerator * 4) / m.denominator
/** Meters whose beats are groups of three: 6/8, 9/8, 12/8 (not 3/8, which has three beats of its own). */
export const isCompound = (m: Meter) => m.denominator >= 8 && m.numerator > 3 && m.numerator % 3 === 0
/** Quarter notes per beat as written: 6/8 is counted in dotted quarters, 2/2 in halves, 3/8 in quavers. */
export const writtenBeat = (m: Meter) => ((isCompound(m) ? 3 : 1) * 4) / m.denominator
const usable = (m: Meter) => Number.isFinite(barLength(m)) && barLength(m) >= 0.25

type Barred = Pick<Score, 'meters' | 'beatsPerBar' | 'totalBeats' | 'upbeat'>
const metersOf = (s: Barred): MeterMark[] => {
  const m = s.meters.filter(usable)
  return m.length ? m : [{ beat: 0, numerator: s.beatsPerBar || 4, denominator: 4 }]
}

/** Every bar of the piece, through all its changes of meter. */
export function barsOf(score: Barred): Bar[] {
  const meters = metersOf(score)
  const upbeat = score.upbeat ?? 0
  const out: Bar[] = []
  let number = upbeat > 0 ? 0 : 1
  meters.forEach((m, i) => {
    const length = barLength(m)
    const next = meters[i + 1]?.beat ?? Infinity
    for (let start = i > 0 ? m.beat : upbeat > 0 ? upbeat - length : 0; start < Math.min(next, score.totalBeats) - 1e-6; start += length) {
      out.push({ number: number++, start, length: Math.min(length, next - start), beat: writtenBeat(m) })
    }
  })
  return out.length ? out : [{ number: 1, start: 0, length: barLength(meters[0]), beat: writtenBeat(meters[0]) }]
}

/** Index of the bar a position falls in (the last one, for anything after the end). */
export function barIndexAt(bars: readonly Bar[], position: number): number {
  let lo = 0
  let hi = bars.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (bars[mid].start <= position + 1e-6) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** "Bar 12, beat 3" for a position in quarter notes. */
export function barAndBeat(bars: readonly Bar[], position: number): { bar: number; beat: number } {
  const b = bars[barIndexAt(bars, Math.max(0, position))]
  const into = Math.max(0, position) - b.start + 1e-6
  return { bar: b.number + Math.floor(into / b.length), beat: Math.floor((into % b.length) / b.beat) + 1 }
}

/** The meter in force for most of the piece. */
export function mainMeter(score: Barred): MeterMark {
  const meters = metersOf(score)
  const time = new Map<string, number>()
  const key = (m: Meter) => `${m.numerator}/${m.denominator}`
  meters.forEach((m, i) => time.set(key(m), (time.get(key(m)) ?? 0) + Math.max(0, (meters[i + 1]?.beat ?? Math.max(score.totalBeats, m.beat)) - m.beat)))
  return meters.reduce((best, m) => (time.get(key(m))! > time.get(key(best))! ? m : best))
}

/**
 * Many files do not say that the music begins with an upbeat: their bar lines are counted from the first note, and every "first beat of
 * the bar" is the wrong one. Long and low notes tell: they stand on the real first beats. Only strong evidence moves the bar lines.
 */
export function findUpbeat(notes: readonly ScoreNote[], meter: Meter): number {
  const slots = Math.round(barLength(meter) * 2) // quavers
  if (slots < 2) return 0
  const weight = new Array<number>(slots).fill(0)
  let counted = 0
  let pitched = 0
  for (const n of notes) {
    if (n.kit) continue
    pitched++
    const at = n.startBeat * 2
    if (Math.abs(at - Math.round(at)) > 0.05) continue
    counted++
    weight[Math.round(at) % slots] += Math.min(slots / 2, n.durationBeats) * (n.midi < 55 ? 2 : 1)
  }
  if (counted < 40 || counted < pitched / 2) return 0
  const most = Math.max(...weight)
  return weight[0] >= 0.7 * most ? 0 : weight.findIndex((w) => w >= 0.85 * most) / 2
}
