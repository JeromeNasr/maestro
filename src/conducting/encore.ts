import type { ExpressionMode } from '@/audio/expression'
import type { MixerState } from '@/audio/mixer'
import type { Score } from '@/audio/score'
import type { TempoGoal } from '@/audio/sequencer'

/** One thing the conductor changed, at the place in the music where it happened. */
interface Change { pos: number; tempo?: TempoGoal; level?: number; mix?: MixerState }

/** A performance as it was conducted: not a sound recording but the conductor's own instructions, so the orchestra can play it again. */
export interface Take {
  score: Score
  shapedWith: ExpressionMode
  start: { tempo: TempoGoal; level: number; mix: MixerState }
  changes: readonly Change[]
  seconds: number
}

/** Notes every tempo, loudness and mix instruction while a piece plays. Nothing about the hands themselves is kept. */
export class TakeRecorder {
  private take: { score: Score; shapedWith: ExpressionMode; start: Take['start']; changes: Change[] } | null = null

  begin(score: Score, shapedWith: ExpressionMode, start: Take['start']) {
    this.take = { score, shapedWith, start, changes: [] }
  }
  get active() {
    return this.take !== null
  }
  add(c: Change) {
    this.take?.changes.push(c)
  }
  finish(seconds: number): Take | null {
    const t = this.take
    this.take = null
    return t && seconds >= 5 ? { ...t, seconds } : null
  }
}

/** Gives the instructions back at the same places in the score. */
export class TakePlayer {
  private i = 0
  constructor(readonly take: Take, private out: { tempo(t: TempoGoal): void; level(l: number): void; mix(m: MixerState): void }) {}

  begin() {
    this.i = 0
    this.out.mix(this.take.start.mix)
    this.out.tempo(this.take.start.tempo)
    this.out.level(this.take.start.level)
  }
  /** The music has reached `pos` (beats): apply everything that had been asked for by then. */
  reach(pos: number) {
    const c = this.take.changes
    while (this.i < c.length && c[this.i].pos <= pos) {
      const x = c[this.i++]
      if (x.tempo) this.out.tempo(x.tempo)
      if (x.level !== undefined) this.out.level(x.level)
      if (x.mix) this.out.mix(x.mix)
    }
  }
}
