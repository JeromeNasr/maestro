import { AIR_VOICES, laneAt, laneBand, ladder, LANES, levelAt, openHand, padAt, Striker, TuneGuide, TUNES } from './airField'

describe('air instrument', () => {
  it('higher hand, higher note; every lane can be reached at the middle of its band', () => {
    for (let i = 0; i < LANES; i++) {
      const b = laneBand(i)
      expect(laneAt(b.top + b.height / 2, null)).toBe(i)
    }
    expect(laneAt(0, null)).toBe(LANES - 1)
    expect(laneAt(1, null)).toBe(0)
  })
  it('a trembling hand on an edge stays on one note', () => {
    const edge = laneBand(3).top
    const seen = new Set<number>()
    let cur: number | null = 3
    for (let i = 0; i < 40; i++) seen.add((cur = laneAt(edge + (i % 2 ? 0.012 : -0.012), cur)))
    expect([...seen]).toEqual([3])
  })
  it('the five-note ladder has no fa or si, so nothing clashes with the chords', () => {
    for (const v of AIR_VOICES) for (const m of ladder(v, 'five')) expect([5, 11]).not.toContain((m - v.base) % 12)
  })
  it('fist rests, open hand plays, unclear changes nothing', () => {
    expect([openHand(4, false), openHand(0, true), openHand(2, true), openHand(2, false)]).toEqual([true, false, true, false])
    expect(levelAt(0.2)).toBeGreaterThan(levelAt(0.8))
    expect([padAt(0), padAt(0.3), padAt(0.99)]).toEqual([0, 1, 3])
  })
  for (const fps of [12, 30]) {
    it(`one stroke, one hit at ${fps} frames a second; slow movement and trembling give none`, () => {
      const count = (y: (t: number) => number, sec: number) => {
        const s = new Striker()
        let n = 0
        for (let t = 0; t < sec; t += 1 / fps) if (s.feed(t * 1000, y(t)) !== null) n++
        return n
      }
      expect(count((t) => 0.5 - 0.15 * Math.cos(2 * Math.PI * 2 * t), 5)).toBe(10)
      expect(count((t) => 0.5 - 0.15 * Math.cos(2 * Math.PI * 0.2 * t), 10)).toBe(0)
      expect(count((t) => 0.5 + 0.01 * Math.sin(t * 40), 5)).toBe(0)
    })
  }
  it('a harder stroke is louder', () => {
    const hit = (d: number) => { const s = new Striker(); s.feed(0, 0.3); return s.feed(60, 0.3 + d)! }
    expect(hit(0.2)).toBeGreaterThan(hit(0.08))
  })
  it('tune guide: notes in passing do not count, repeated notes sound again, and it ends', () => {
    const g = new TuneGuide([0, 0, 4])
    expect([g.feed(0, 0), g.feed(300, 0), g.feed(600, 0)]).toEqual([null, 'again', 'step'])
    expect([g.feed(650, 1), g.feed(700, 2), g.feed(750, 4), g.feed(900, 4), g.feed(1100, 4)]).toEqual([null, null, null, null, 'done'])
    expect(g.next).toBeNull()
    for (const t of TUNES) expect(t.steps.every((s) => s >= 0 && s < LANES)).toBe(true)
  })
})
