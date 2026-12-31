import { DEFAULT_GESTURE_CONFIG, type TimeSignature } from '@/config/gestureConfig'
import { rng } from '@/test/fixtures'
import { DemoSource } from '@/vision/demoSource'
import { HandPipeline } from '@/vision/handPipeline'
import { GestureEngine } from './gestureEngine'

/**
 * A slow computer sees a handful of pictures a second, unevenly spaced. A steady conductor must still be read as steady: the beats lie between
 * the pictures, and the first and last part of a stroke may fall between two of them.
 */
const SECONDS = 24

function conduct(ts: TimeSignature, style: 'bounce' | 'flowing', bpm: number, fps: number, seed: number) {
  const src = new DemoSource({ dropouts: false, noise: 0.004, handSize: 0.12, timeSignature: ts, style, bpm, seed })
  const pipe = new HandPipeline({ getConfig: () => DEFAULT_GESTURE_CONFIG, getHandedness: () => ({ swap: true, verified: true, origin: 'demo' }) })
  const engine = new GestureEngine({ getConfig: () => DEFAULT_GESTURE_CONFIG })
  engine.setTimeSignature(ts)
  engine.setTransport('playing')
  const r = rng(seed)
  const places: number[] = []
  const seen: { t: number; off: number | null; steady: number }[] = []
  for (let t = r() * 100; t < SECONDS * 1000; t += (1000 / fps) * (0.75 + 0.5 * r())) {
    for (const e of engine.process(pipe.process(src.detect(t), t, 'demo'))) if (e.type === 'beat') places.push(e.beatInBar)
    const { bpm: read, tempoStability } = engine.snapshot
    seen.push({ t, off: read === null ? null : Math.abs(read / bpm - 1), steady: tempoStability ?? 0 })
  }
  const later = seen.filter((s) => s.t > (SECONDS * 1000) / 2)
  const lastWrong = seen.filter((s) => s.off === null || s.off > 0.05).at(-1)?.t ?? 0
  return {
    found: places.length / ((SECONDS * bpm) / 60 - 2),
    outOfOrder: places.filter((b, i) => i > 0 && b !== (places[i - 1] % Number(ts[0])) + 1).length,
    first: seen.find((s) => s.off !== null)?.off ?? 1,
    settledAfterBeats: (lastWrong * bpm) / 60000,
    steady: later.reduce((a, s) => a + s.steady, 0) / later.length,
  }
}

describe('a steady conductor on a slow computer', () => {
  // measured before the beats were timed between the pictures: at 7 a second 40 beats out of order, right after 17 beats, 69 % steady
  it.each([
    [7, 0.03, 9.5, 0.82],
    [10, 0.02, 8, 0.86],
    [13, 0.02, 7, 0.88],
    [30, 0.01, 6.5, 0.9],
  ])('%i pictures a second: beats in order, the first tempo right, and steady', (fps, first, beats, steady) => {
    const runs = (['4/4', '3/4', '2/4'] as const).flatMap((ts) =>
      (['bounce', 'flowing'] as const).flatMap((style) => [64, 88, 112, 128].flatMap((bpm) => [3, 4].map((seed) => conduct(ts, style, bpm, fps, seed)))),
    )
    const mean = (pick: (r: (typeof runs)[number]) => number) => runs.reduce((a, r) => a + pick(r), 0) / runs.length
    expect(Math.min(...runs.map((r) => r.found))).toBeGreaterThan(0.88)
    expect(runs.reduce((a, r) => a + r.outOfOrder, 0)).toBeLessThanOrEqual(fps < 10 ? 10 : 0) // of about 1900
    expect(mean((r) => r.first)).toBeLessThan(first)
    expect(mean((r) => r.settledAfterBeats)).toBeLessThan(beats)
    expect(mean((r) => r.steady)).toBeGreaterThan(steady)
  })
})
