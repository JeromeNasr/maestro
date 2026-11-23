import { createPersistentStore, createStore, type Store } from '@/lib/store'
import type { ConductingEvent, GestureSnapshot } from '@/gesture/types'

/**
 * Practice goals: small, measurable targets for the right hand, scored from what the gesture engine really decided.
 *   steady  16 beats in a row with a steady tempo (stability ≥ 0.88)
 *   tempo   16 beats in a row within ±3 BPM of a tempo you choose
 *   clean   12 clear beats in a row, with no stroke rejected in between
 * A miss starts the run again. Completing a goal is counted and remembered on this device.
 */
export type GoalKind = 'steady' | 'tempo' | 'clean'
export const GOALS: Record<GoalKind, { label: string; need: number; blurb: string }> = {
  steady: { label: 'Steady hands', need: 16, blurb: '16 beats in a row with an even tempo.' },
  tempo: { label: 'Hit the tempo', need: 16, blurb: '16 beats in a row within ±3 BPM of your target.' },
  clean: { label: 'Clean beats', need: 12, blurb: '12 clear beats in a row, with no stroke thrown away.' },
}
export const STEADY_MIN = 0.88
export const TEMPO_TOLERANCE_BPM = 3

export interface PracticeState {
  goal: GoalKind | null
  targetBpm: number
  /** Beats in the current run. */
  run: number
  /** Increases each time the goal is completed (the UI celebrates when it changes). */
  completions: number
  /** Last miss, in words, to help the player. */
  hint: string
}

export interface PracticeTotals { steady: number; tempo: number; clean: number; bestRun: number }
export const practiceTotals = createPersistentStore<PracticeTotals>('maestro.practice.v1', { steady: 0, tempo: 0, clean: 0, bestRun: 0 }, (raw) => {
  const r = (raw ?? {}) as Partial<PracticeTotals>
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
  return { steady: n(r.steady), tempo: n(r.tempo), clean: n(r.clean), bestRun: n(r.bestRun) }
})

export class PracticeTracker {
  readonly store: Store<PracticeState> = createStore<PracticeState>({ goal: null, targetBpm: 80, run: 0, completions: 0, hint: '' })
  constructor(private totals: Store<PracticeTotals> = practiceTotals) {}

  setGoal(goal: GoalKind | null, targetBpm?: number) {
    this.store.set((s) => ({ ...s, goal, run: 0, hint: '', targetBpm: targetBpm ?? s.targetBpm }))
  }

  /** Feed what the gesture engine produced for one frame. */
  feed(events: readonly ConductingEvent[], snapshot: GestureSnapshot) {
    const s = this.store.get()
    if (!s.goal) return
    for (const e of events) {
      if (e.type === 'stroke-rejected') {
        if (s.goal === 'clean') this.miss('A stroke was thrown away. Make each beat one clear stroke.')
        continue
      }
      if (e.type !== 'beat') continue
      let ok: boolean
      let why: string
      if (s.goal === 'steady') {
        const st = snapshot.tempoStability
        ok = st !== null && st >= STEADY_MIN
        why = 'The tempo wobbled. Keep the beats evenly spaced.'
      } else if (s.goal === 'tempo') {
        ok = snapshot.bpm !== null && Math.abs(snapshot.bpm - this.store.get().targetBpm) <= TEMPO_TOLERANCE_BPM
        why = snapshot.bpm === null ? 'Keep beating until a tempo is found.' : snapshot.bpm > this.store.get().targetBpm ? 'A little too fast.' : 'A little too slow.'
      } else {
        ok = e.confidence >= 0.7 && e.usedForTempo
        why = 'That beat was not clear enough. Make the stop at the bottom of the stroke definite.'
      }
      if (ok) this.hit()
      else this.miss(why)
    }
  }

  private hit() {
    const s = this.store.get()
    if (!s.goal) return
    const run = s.run + 1
    if (run >= GOALS[s.goal].need) {
      const goal = s.goal
      this.totals.set((t) => ({ ...t, [goal]: t[goal] + 1, bestRun: Math.max(t.bestRun, run) }))
      this.store.set({ ...s, run: 0, completions: s.completions + 1, hint: '' })
    } else {
      this.store.set({ ...s, run, hint: '' })
      this.totals.set((t) => (run > t.bestRun ? { ...t, bestRun: run } : t))
    }
  }

  private miss(hint: string) {
    this.store.set((s) => (s.run === 0 && s.hint === hint ? s : { ...s, run: 0, hint }))
  }
}
