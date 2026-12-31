import { TapTempo } from './tapTempo'

describe('TapTempo', () => {
  it('needs three taps, then reads the tempo', () => {
    const t = new TapTempo()
    expect(t.tap(0)).toBeNull()
    expect(t.tap(750)).toBeNull()
    expect(t.tap(1500)).toBeCloseTo(80, 1)
  })
  it('is barely moved by one sloppy tap', () => {
    const t = new TapTempo()
    let bpm: number | null = null
    ;[0, 500, 1000, 1500, 2060, 2500, 3000, 3500].forEach((ms) => (bpm = t.tap(ms)))
    expect(bpm).toBeGreaterThan(116)
    expect(bpm).toBeLessThan(124)
  })
  it('follows a new tempo from its second beat on, in both directions', () => {
    for (const [from, to] of [[120, 60], [60, 120], [100, 76]]) {
      const t = new TapTempo()
      let ms = 0
      for (let i = 0; i < 9; i++) t.tap((ms += 60000 / from))
      const first = t.tap((ms += 60000 / to))!
      expect(first, `${from} to ${to}, first beat`).toBeGreaterThan(Math.min(from, to))
      expect(first).toBeLessThan(Math.max(from, to))
      expect(t.tap(ms + 60000 / to), `${from} to ${to}, second beat`).toBeCloseTo(to, 0)
    }
  })
  it('a slowly growing tempo is still smoothed, and a missed beat is forgotten after two', () => {
    const t = new TapTempo()
    let ms = 0
    for (let i = 0; i < 12; i++) t.tap((ms += 600 - i * 12))
    expect(t.bpm()).toBeGreaterThan(114)
    expect(t.bpm()).toBeLessThan(128)
    const m = new TapTempo()
    ;[0, 500, 1000, 1500, 2500, 3000].forEach((x) => m.tap(x)) // the beat at 2000 is missing
    expect(m.bpm()).toBeLessThan(118)
    expect(m.tap(3500)).toBeCloseTo(120, 0)
  })
  it('starts over after a long pause and ignores double-tap bounces', () => {
    const t = new TapTempo()
    ;[0, 500, 1000].forEach((ms) => t.tap(ms))
    expect(t.tap(1050)).toBeCloseTo(120, 0) // 50 ms later: a bounce, not a beat
    expect(t.tap(10_000)).toBeNull() // pause: start again
    expect(t.tap(10_600)).toBeNull()
    expect(t.tap(11_200)).toBeCloseTo(100, 1)
  })
  it('refuses tempos outside the playable range', () => {
    const t = new TapTempo()
    ;[0, 2300, 4600].forEach((ms) => t.tap(ms))
    expect(t.bpm()).toBeNull() // 26 BPM
    const f = new TapTempo()
    ;[0, 200, 400].forEach((ms) => f.tap(ms))
    expect(f.bpm()).toBeNull() // 300 BPM
  })
})
