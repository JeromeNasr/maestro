import { BEAT, due, LayerRecorder, LOOP_SEC, tidy } from './loop'
import { toWav } from './loopFile'

const n = (at: number) => ({ id: 'violins' as const, midi: 60, at, seconds: 0.5, level: 0.3, hit: false })
describe('loop', () => {
  it('every note comes exactly once in each pass, however the time is cut up', () => {
    const notes = [n(0), n(3.3), n(LOOP_SEC - 0.01)]
    const all: number[] = []
    for (let t = 5; t < 5 + LOOP_SEC * 3; t += 0.07) all.push(...due(notes, 5, t, Math.min(t + 0.07, 5 + LOOP_SEC * 3)).map((d) => d.when))
    expect(all.length).toBe(9)
    expect(all).toEqual([...all].sort((a, b) => a - b))
  })
  it('tidies to half beats, and the end is the beginning', () => {
    expect(tidy(BEAT * 1.1)).toBeCloseTo(BEAT)
    expect(tidy(LOOP_SEC - 0.02)).toBe(0)
  })
  it('a note held over the end is cut there; one played long before the start is not kept', () => {
    const r = new LayerRecorder(10, true)
    r.hold(0, { id: 'tuba', midi: 36, level: 0.3 }, 8)
    r.hold(0, null, 8.5)
    r.hold(0, { id: 'tuba', midi: 38, level: 0.3 }, 10 + LOOP_SEC - BEAT)
    r.hit('snareDrum', 38, 0.8, 10 + BEAT * 2.05)
    const out = r.finish()
    expect(out.map((x) => x.midi)).toEqual([38, 38])
    expect(out[0]).toMatchObject({ hit: true, at: BEAT * 2 })
    expect(out[1].at + out[1].seconds).toBeLessThanOrEqual(LOOP_SEC)
  })
  it('writes a correct WAV header and samples', () => {
    const v = new DataView(toWav([Float32Array.of(0, 1), Float32Array.of(-1, 2)], 44100))
    expect(v.byteLength).toBe(52)
    expect([v.getUint32(24, true), v.getUint32(40, true)]).toEqual([44100, 8])
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([0, -32767, 32767, 32767])
  })
})
