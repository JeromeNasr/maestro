import { createStore } from '@/lib/store'
import { nextWish, pointsFor, WishGame, WISHES } from './wishes'

const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length] }

/** A player who gets there `delay` seconds after each wish. */
function play(delay: number, opts: { demo?: boolean; until?: number } = {}) {
  const best = createStore(0)
  const g = new WishGame(seq(0.1, 0.6, 0.3, 0.8, 0.2), best)
  g.begin(100, 0)
  let bpm = 100
  let level = 0.5
  let since = 0
  let index = -1
  for (let t = 0; t < (opts.until ?? 400) && g.playing; t += 0.1) {
    const s = g.store.get()
    if (s.wish && s.index !== index) { index = s.index; since = t }
    if (s.wish && t - since >= delay) {
      const mid = (r: [number, number], from: number) => (from >= r[0] && from <= r[1] ? from : r[1] === Infinity ? r[0] + 1 : r[0] === 0 ? r[1] * 0.98 : (r[0] + r[1]) / 2)
      if (s.wish.tempo) bpm = mid(s.wish.tempo, bpm)
      if (s.wish.level) level = mid(s.wish.level, level)
    }
    g.feed({ sec: t, bpm, level, demo: !!opts.demo })
  }
  return { g, best }
}

describe('the composer’s wishes', () => {
  it('a quick conductor gets full marks for all eight, and the best score is kept', () => {
    const { g, best } = play(1)
    const s = g.store.get()
    expect(s.phase).toBe('done')
    expect(s.results).toHaveLength(WISHES)
    expect(s.score).toBe(800)
    expect(s.record).toBe(true)
    expect(best.get()).toBe(800)
    expect(s.results.slice(-2).every((r) => r.term.includes(' e '))).toBe(true) // the last two ask for both
  })
  it('slower is worth less, and never reacting is worth nothing', () => {
    const late = play(8).g.store.get()
    expect(late.score).toBeGreaterThan(300)
    expect(late.score).toBeLessThan(760)
    const never = play(1e9).g.store.get()
    expect(never.score).toBe(0)
    expect(never.results.every((r) => r.sec === null)).toBe(true)
  })
  it('never asks for what the orchestra does already, nor for the impossible', () => {
    const rnd = (() => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647 })()
    for (let i = 0; i < 2000; i++) {
      const bpm = 60 + rnd() * 80
      const level = rnd()
      const w = nextWish(i % WISHES, bpm, level, 100, '', rnd)
      const again = nextWish(i % (WISHES - 2), bpm, level, 100, w.term, rnd)
      expect(again.term).not.toBe(w.term) // never the same twice in a row
      const already = (!w.tempo || (bpm >= w.tempo[0] && bpm <= w.tempo[1])) && (!w.level || (level >= w.level[0] && level <= w.level[1]))
      expect(already).toBe(false)
      if (w.tempo?.[1] === Infinity) expect(w.tempo[0]).toBeLessThanOrEqual(140)
      if (w.tempo?.[0] === 0) expect(w.tempo[1]).toBeGreaterThanOrEqual(61)
    }
  })
  it('passing through is not enough: it has to be held', () => {
    const g = new WishGame(seq(0.1), createStore(0))
    g.begin(100, 0)
    g.feed({ sec: 7, bpm: 100, level: 0.5, demo: false })
    expect(g.store.get().wish!.term).toBe('più mosso')
    g.feed({ sec: 8, bpm: 120, level: 0.5, demo: false })
    g.feed({ sec: 9, bpm: 105, level: 0.5, demo: false })
    g.feed({ sec: 10, bpm: 120, level: 0.5, demo: false })
    expect(g.store.get().results).toEqual([])
    g.feed({ sec: 11.6, bpm: 120, level: 0.5, demo: false })
    expect(g.store.get().results[0]).toMatchObject({ sec: 3, points: 100 })
  })
  it('scores of the virtual conductor and of unfinished games are shown but not kept', () => {
    expect(play(1, { demo: true }).best.get()).toBe(0)
    const { g, best } = play(1, { until: 20 })
    g.stopped()
    expect(g.store.get()).toMatchObject({ phase: 'done', record: false })
    expect(best.get()).toBe(0)
  })
  it('points fall from 100 to 40', () => {
    expect([pointsFor(2, 15), pointsFor(5, 15), pointsFor(10, 15), pointsFor(15, 15)]).toEqual([100, 100, 70, 40])
  })
})
