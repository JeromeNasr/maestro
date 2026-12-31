import type { InstrumentId } from '@/audio/instruments'

/**
 * The loop: sixteen beats that repeat, shared by the accompanying chords and up to six layers of the player's own notes. Times are seconds
 * from the start of the loop. No sound and no clock in here.
 */
export const BEAT = 0.65
export const LOOP_BEATS = 16
export const LOOP_SEC = BEAT * LOOP_BEATS
export const MAX_LAYERS = 6

export interface LoopNote { id: InstrumentId; midi: number; at: number; seconds: number; /** Loudness of a held note, strength of a hit. */ level: number; hit: boolean }
export interface Layer { key: number; name: string; notes: readonly LoopNote[] }

/** To the nearest half beat; the very end of the loop is its beginning. */
export const tidy = (at: number): number => (Math.round(at / (BEAT / 2)) % (LOOP_BEATS * 2)) * (BEAT / 2)

/** Everything that begins in [from, to), when the loop has been running since `origin`. */
export function due(notes: readonly LoopNote[], origin: number, from: number, to: number): { note: LoopNote; when: number }[] {
  const out: { note: LoopNote; when: number }[] = []
  for (let c = Math.max(0, Math.floor((from - origin) / LOOP_SEC)); origin + c * LOOP_SEC < to; c++) {
    for (const note of notes) {
      const when = origin + c * LOOP_SEC + note.at
      if (when >= from - 1e-9 && when < to - 1e-9) out.push({ note, when })
    }
  }
  return out.sort((a, b) => a.when - b.when)
}

/** Writes down what is played during one pass of the loop, for two hands at once. */
export class LayerRecorder {
  private notes: LoopNote[] = []
  private down: ({ id: InstrumentId; midi: number; at: number; level: number } | null)[] = [null, null]
  /** A note begun up to this long before the first beat was meant for it. */
  static readonly EARLY = 0.25
  constructor(readonly start: number, private snap: boolean) {}

  private rel(t: number) {
    return t - this.start
  }
  /** Begun during the count-in and still sounding: an open hand is never silent, so this is the first note of the layer. */
  private heldOver(at: number) {
    return at < -LayerRecorder.EARLY
  }
  private place(at: number) {
    return this.snap ? tidy(Math.max(0, at)) : Math.max(0, at)
  }
  /** A hand's note changed (null = silence). */
  hold(hand: 0 | 1, note: { id: InstrumentId; midi: number; level: number } | null, t: number) {
    const at = this.rel(t)
    const was = this.down[hand]
    if (was) {
      const unit = BEAT / 2
      const from = this.heldOver(was.at) ? 0 : was.at
      const long = Math.min(LOOP_SEC, at) - from
      if (long > (this.heldOver(was.at) ? unit / 2 : 0.06)) this.notes.push({ id: was.id, midi: was.midi, at: this.place(from), seconds: this.snap ? Math.max(unit, Math.round(long / unit) * unit) * 0.96 : long, level: was.level, hit: false })
    }
    this.down[hand] = note && at < LOOP_SEC ? { ...note, at } : null
  }
  hit(id: InstrumentId, midi: number, level: number, t: number) {
    const at = this.rel(t)
    if (!this.heldOver(at) && at < LOOP_SEC) this.notes.push({ id, midi, at: this.place(at), seconds: 1, level, hit: true })
  }
  finish(): LoopNote[] {
    for (const h of [0, 1] as const) this.hold(h, null, this.start + LOOP_SEC)
    return this.notes.sort((a, b) => a.at - b.at)
  }
}

const CHORDS: readonly (readonly [InstrumentId, number])[][] = [
  [['cellos', 36], ['cellos', 43], ['violas', 60], ['violas', 64]],
  [['cellos', 45], ['cellos', 40], ['violas', 60], ['violas', 64]],
  [['cellos', 41], ['cellos', 48], ['violas', 57], ['violas', 65]],
  [['cellos', 43], ['cellos', 38], ['violas', 59], ['violas', 62]],
]
/** Do, La minor, Fa, Sol, four beats each: every note of the five-note ladder fits above them. */
export const CHORD_NOTES: readonly LoopNote[] = CHORDS.flatMap((c, i) => c.map(([id, midi]) => ({ id, midi, at: i * 4 * BEAT, seconds: 4 * BEAT - 0.1, level: 0.11, hit: false })))
