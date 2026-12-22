import type { InstrumentId } from '@/audio/instruments'
import { indexScore, visibleNotes } from '@/audio/scoreView'
import { DEFAULT_INSTRUMENT } from '@/audio/instruments'
import type { Score } from '@/audio/score'

export interface Sounding { id: InstrumentId; midi: number; velocity: number; /** beats since the note began */ age: number }

/** Answers "who is playing what right now?" for the stage, from the real score. */
export class NoteTrack {
  private idx
  private range = new Map<InstrumentId, [number, number]>()
  constructor(score: Score) {
    this.idx = indexScore(score)
    for (const n of score.notes) {
      const id = n.instrument ?? DEFAULT_INSTRUMENT[n.section]
      const r = this.range.get(id)
      if (!r) this.range.set(id, [n.midi, n.midi])
      else if (n.midi < r[0]) r[0] = n.midi
      else if (n.midi > r[1]) r[1] = n.midi
    }
  }
  rangeOf(id: InstrumentId): [number, number] {
    return this.range.get(id) ?? [48, 72]
  }
  plays(id: InstrumentId): boolean {
    return this.range.has(id)
  }
  at(pos: number): Sounding[] {
    // drum hits are written very short; keep them lit for half a beat so they can be seen
    const out: Sounding[] = []
    for (const n of visibleNotes(this.idx, pos - 0.5, pos + 0.001)) {
      const age = pos - n.startBeat
      const shown = Math.max(n.durationBeats, n.section === 'percussion' ? 0.5 : 0.12)
      if (age >= 0 && age < shown) out.push({ id: n.instrument ?? DEFAULT_INSTRUMENT[n.section], midi: n.midi, velocity: n.velocity, age })
    }
    return out
  }
}
