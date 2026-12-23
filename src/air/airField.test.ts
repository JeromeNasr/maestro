import { makeHandLandmarks } from '@/vision/demoSource'
import { AIR_VOICES, EchoJudge, Grip, growPhrase, laneAt, laneBand, ladder, LANES, levelAt, openness, padAt, slidePitch, Striker, TuneGuide, TUNES } from './airField'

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
  it('fist rests, open hand plays, unclear or a single bad frame changes nothing', () => {
    const open = openness(makeHandLandmarks(0.5, 0.5, 0.12, 'right'), 4 / 3)!
    const fist = openness(makeHandLandmarks(0.5, 0.5, 0.12, 'right', 4 / 3, 0), 4 / 3)!
    const oneLost = openness(makeHandLandmarks(0.5, 0.5, 0.12, 'right', 4 / 3, 3), 4 / 3)! // one finger misread as curled
    const g = new Grip()
    expect([open, fist, oneLost, fist, 1.3, fist, fist, 1.3, open].map((o) => g.feed(o))).toEqual([true, true, true, true, true, true, false, false, true])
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
  it('sliding: in tune at the middle of every band, always between the neighbours on the way', () => {
    const notes = ladder(AIR_VOICES[0], 'eight')
    for (let i = 0; i < LANES; i++) {
      const b = laneBand(i)
      expect(slidePitch(b.top + b.height / 2, notes)).toBeCloseTo(notes[i], 5)
    }
    let last = -Infinity
    for (let y = 1; y >= 0; y -= 0.01) {
      const p = slidePitch(y, notes)
      expect(p).toBeGreaterThanOrEqual(last)
      last = p
    }
  })
  it('echo: phrases grow by one, never repeat a note twice in a row, and stay on the ladder', () => {
    let s: number[] = []
    let x = 7
    const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 60; i++) {
      const n = growPhrase(s, rnd)
      expect(n.slice(0, -1)).toEqual(s)
      expect(n[n.length - 1]).not.toBe(s[s.length - 1])
      expect(n.every((l) => l >= 0 && l < LANES)).toBe(true)
      s = n
    }
  })
  it('echo judge: passing over and staying are forgiven, holding a wrong note is not', () => {
    const j = new EchoJudge([2, 5])
    expect([j.feed(0, 2), j.feed(300, 2), j.feed(2000, 2), j.feed(2100, 3), j.feed(2200, 4), j.feed(2300, 5), j.feed(2600, 5)]).toEqual([null, 'step', null, null, null, null, 'done'])
    const k = new EchoJudge([2])
    expect([k.feed(0, 4), k.feed(300, 4), k.feed(600, 4)]).toEqual([null, null, 'wrong'])
  })
  it('tune guide: notes in passing do not count, repeated notes sound again, and it ends', () => {
    const g = new TuneGuide([0, 0, 4])
    expect([g.feed(0, 0), g.feed(300, 0), g.feed(600, 0)]).toEqual([null, 'again', 'step'])
    expect([g.feed(650, 1), g.feed(700, 2), g.feed(750, 4), g.feed(900, 4), g.feed(1100, 4)]).toEqual([null, null, null, null, 'done'])
    expect(g.next).toBeNull()
    for (const t of TUNES) expect(t.steps.every((s) => s >= 0 && s < LANES)).toBe(true)
  })
})
