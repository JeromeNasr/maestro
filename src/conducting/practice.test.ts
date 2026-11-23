import { createStore } from '@/lib/store'
import { PracticeTracker, type PracticeTotals } from './practice'
import type { ConductingEvent, GestureSnapshot } from '@/gesture/types'

const beat = (confidence = 0.9, usedForTempo = true) => ({ type: 'beat', confidence, usedForTempo }) as unknown as ConductingEvent
const reject = () => ({ type: 'stroke-rejected', reason: 'too-small' }) as unknown as ConductingEvent
const snap = (bpm: number | null, tempoStability: number | null) => ({ bpm, tempoStability }) as unknown as GestureSnapshot
const make = () => {
  const totals = createStore<PracticeTotals>({ steady: 0, tempo: 0, clean: 0, bestRun: 0 })
  return { p: new PracticeTracker(totals), totals }
}

describe('PracticeTracker', () => {
  it('does nothing without a goal', () => {
    const { p } = make()
    p.feed([beat()], snap(80, 1))
    expect(p.store.get().run).toBe(0)
  })
  it('steady: 16 stable beats complete it; one wobble starts over', () => {
    const { p, totals } = make()
    p.setGoal('steady')
    for (let i = 0; i < 10; i++) p.feed([beat()], snap(80, 0.95))
    expect(p.store.get().run).toBe(10)
    p.feed([beat()], snap(80, 0.6))
    expect(p.store.get().run).toBe(0)
    expect(p.store.get().hint).toMatch(/wobbled/)
    for (let i = 0; i < 16; i++) p.feed([beat()], snap(80, 0.95))
    expect(p.store.get().completions).toBe(1)
    expect(p.store.get().run).toBe(0)
    expect(totals.get().steady).toBe(1)
    expect(totals.get().bestRun).toBe(16)
  })
  it('tempo: counts only beats within ±3 BPM of the target and says which way you are off', () => {
    const { p } = make()
    p.setGoal('tempo', 90)
    p.feed([beat()], snap(92.5, 1))
    p.feed([beat()], snap(91, 1))
    expect(p.store.get().run).toBe(2)
    p.feed([beat()], snap(96, 1))
    expect(p.store.get().run).toBe(0)
    expect(p.store.get().hint).toMatch(/too fast/)
    p.feed([beat()], snap(80, 1))
    expect(p.store.get().hint).toMatch(/too slow/)
    p.feed([beat()], snap(null, null))
    expect(p.store.get().run).toBe(0)
  })
  it('clean: needs clear beats, and a rejected stroke breaks the run', () => {
    const { p } = make()
    p.setGoal('clean')
    for (let i = 0; i < 5; i++) p.feed([beat()], snap(80, 1))
    p.feed([reject()], snap(80, 1))
    expect(p.store.get().run).toBe(0)
    for (let i = 0; i < 3; i++) p.feed([beat(0.5)], snap(80, 1)) // unclear beats never count
    expect(p.store.get().run).toBe(0)
    for (let i = 0; i < 12; i++) p.feed([beat()], snap(80, 1))
    expect(p.store.get().completions).toBe(1)
  })
  it('stroke rejections do not matter to the other goals', () => {
    const { p } = make()
    p.setGoal('steady')
    p.feed([beat()], snap(80, 0.95))
    p.feed([reject()], snap(80, 0.95))
    expect(p.store.get().run).toBe(1)
  })
})
