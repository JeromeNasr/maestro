import type { InstrumentId } from '@/audio/instruments'

/** The rules of the air instrument, without camera, sound or DOM. Heights and widths are 0–1 of the picture, 0 = top / left. */

export const LANES = 8
export type ScaleId = 'five' | 'eight'
const STEPS: Record<ScaleId, readonly number[]> = { five: [0, 2, 4, 7, 9, 12, 14, 16], eight: [0, 2, 4, 5, 7, 9, 11, 12] }

export interface AirVoice { id: InstrumentId; label: string; /** The lowest Do of its ladder. */ base: number }
export const AIR_VOICES: readonly AirVoice[] = [
  { id: 'violins', label: 'Violins', base: 60 },
  { id: 'cellos', label: 'Cellos', base: 48 },
  { id: 'flutes', label: 'Flute', base: 72 },
  { id: 'clarinets', label: 'Clarinet', base: 60 },
  { id: 'trumpets', label: 'Trumpet', base: 60 },
  { id: 'horns', label: 'French horn', base: 48 },
  { id: 'tuba', label: 'Tuba', base: 36 },
]
export const ladder = (v: AirVoice, scale: ScaleId): number[] => STEPS[scale].map((s) => v.base + s)

const TOP = 0.14
const BOTTOM = 0.86
/** Which note a height means, lowest = 0. The current note is kept until the hand is clearly past its edge, so it cannot flutter. */
export function laneAt(y: number, current: number | null, lanes = LANES): number {
  const p = ((BOTTOM - y) / (BOTTOM - TOP)) * lanes
  if (current !== null && p > current - 0.22 && p < current + 1.22) return current
  return Math.min(lanes - 1, Math.max(0, Math.floor(p)))
}
/** The band of the picture a lane fills, as fractions from the top. */
export const laneBand = (lane: number, lanes = LANES) => ({ top: BOTTOM - ((lane + 1) / lanes) * (BOTTOM - TOP), height: (BOTTOM - TOP) / lanes })

/** Left hand height → loudness of the held note. */
export const levelAt = (y: number): number => 0.06 + 0.5 * Math.min(1, Math.max(0, (0.85 - y) / 0.65))

/** An open hand plays, a fist rests. In between nothing changes. */
export function openHand(fingers: number, was: boolean): boolean {
  return fingers >= 3 ? true : fingers <= 1 ? false : was
}

export const PADS: readonly { id: InstrumentId; label: string; midi: number }[] = [
  { id: 'timpani', label: 'Timpani', midi: 45 },
  { id: 'bassDrum', label: 'Bass drum', midi: 36 },
  { id: 'snareDrum', label: 'Snare drum', midi: 38 },
  { id: 'cymbals', label: 'Cymbals', midi: 49 },
]
export const padAt = (x: number): number => Math.min(PADS.length - 1, Math.max(0, Math.floor(x * PADS.length)))

/**
 * Recognises a drum stroke of one hand. It answers while the hand is still falling, not when it stops: the camera and the model already
 * cost about a tenth of a second, and a drum that waits any longer feels broken. One stroke gives one hit; the hand must rise again first.
 */
export class Striker {
  private last: { t: number; y: number } | null = null
  private top = 1
  private low = 0
  private armed = true
  reset() {
    this.last = null
    this.armed = true
  }
  /** Strength 0–1 of a hit that happens now, or null. */
  feed(tMs: number, y: number): number | null {
    const l = this.last
    if (!l || tMs - l.t > 300) {
      this.last = { t: tMs, y }
      this.top = this.low = y
      this.armed = true
      return null
    }
    if (tMs <= l.t) return null
    const speed = ((y - l.y) / (tMs - l.t)) * 1000
    this.last = { t: tMs, y }
    if (!this.armed) {
      this.low = Math.max(this.low, y)
      if (y < this.low - 0.035) {
        this.armed = true
        this.top = y
      }
      return null
    }
    this.top = Math.min(this.top, y)
    if (speed < 0.05) this.top = y // resting or rising: the stroke starts from here
    if (speed > 0.8 && y - this.top > 0.055) {
      this.armed = false
      this.low = y
      return Math.min(1, 0.35 + (speed - 0.8) * 0.3)
    }
    return null
  }
}

/** Tunes to follow, as steps of the eight-note ladder. All in the public domain. */
export const TUNES = [
  { id: 'ode', label: 'Ode to Joy', by: 'Beethoven, 1824', steps: [2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 2, 1, 1, 2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 1, 0, 0] },
  { id: 'star', label: 'Twinkle, twinkle', by: 'French song, 18th century', steps: [0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0, 4, 4, 3, 3, 2, 2, 1, 4, 4, 3, 3, 2, 2, 1, 0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0] },
  { id: 'jacques', label: 'Frère Jacques', by: 'French round, 18th century', steps: [0, 1, 2, 0, 0, 1, 2, 0, 2, 3, 4, 2, 3, 4] },
] as const
export type TuneId = (typeof TUNES)[number]['id']

/**
 * Follows a tune at the player's own pace. A note counts once it has been held a moment, so passing over other notes on the way is no
 * mistake. When the next note is the same again, `again` asks for a new attack instead of making the player let go.
 */
export class TuneGuide {
  at = 0
  private since: number | null = null
  constructor(readonly steps: readonly number[], private holdMs = 260) {}
  get next(): number | null {
    return this.steps[this.at] ?? null
  }
  get done(): boolean {
    return this.at >= this.steps.length
  }
  feed(tMs: number, lane: number | null): 'again' | 'step' | 'done' | null {
    if (this.done) return null
    if (lane !== this.next) {
      this.since = null
      return null
    }
    this.since ??= tMs
    if (tMs - this.since < this.holdMs) return null
    this.at++
    this.since = null
    if (this.done) return 'done'
    if (this.next !== lane) return 'step'
    this.since = tMs
    return 'again'
  }
}
