import { renderApplause } from './applause'

it('applause: audible, never clipping, in both ears, and it dies away', () => {
  let x = 1
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647
  const [l, r] = renderApplause(8000, 6, 40, rnd)
  const rms = (a: Float32Array, from: number, to: number) => Math.sqrt(a.slice(from * 8000, to * 8000).reduce((s, v) => s + v * v, 0) / ((to - from) * 8000))
  expect(Math.max(...l.map(Math.abs), ...r.map(Math.abs))).toBeLessThanOrEqual(0.5001)
  expect(rms(l, 1, 3)).toBeGreaterThan(0.02)
  expect(rms(r, 1, 3)).toBeGreaterThan(0.02)
  expect(rms(l, 5.8, 6)).toBeLessThan(rms(l, 1, 3) / 4)
})
