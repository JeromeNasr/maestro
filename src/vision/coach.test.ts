import { FramingCoach, meanLuma } from './coach'
import type { HandFrame } from './types'

const hand = (x: number, handSize = 0.12) => ({ status: 'tracking', palm: { x, y: 0.5 }, handSize })
const run = (left: unknown, right: unknown, sec = 6, c = new FramingCoach()) => {
  for (let t = 0; t <= sec * 1000; t += 50) c.add({ timestampMs: t, left, right } as unknown as HandFrame)
  return c
}

describe('camera advice', () => {
  it('has nothing to say when all is well, or when no hands are seen (the panel says that)', () => {
    expect(run(hand(0.3), hand(0.7)).advice).toBeNull()
    expect(run(null, null).advice).toBeNull()
  })
  it('notices too close, too far, and a hand that lives at the edge', () => {
    expect(run(hand(0.3, 0.4), hand(0.7, 0.4)).advice).toMatch(/Step back/)
    expect(run(null, hand(0.7, 0.03)).advice).toMatch(/closer/)
    expect(run(hand(0.3), hand(0.97)).advice).toMatch(/right hand/)
  })
  it('one touch of the edge is not worth mentioning', () => {
    const c = run(hand(0.3), hand(0.7))
    c.add({ timestampMs: 6100, left: hand(0.3), right: hand(0.98) } as unknown as HandFrame)
    expect(c.advice).toBeNull()
  })
  it('a dark picture comes first', () => {
    const c = run(null, null)
    c.brightness(meanLuma(new Uint8ClampedArray([20, 20, 20, 255, 30, 30, 30, 255])))
    expect(c.advice).toMatch(/dark/)
    c.brightness(meanLuma(new Uint8ClampedArray([200, 200, 200, 255])))
    expect(c.advice).toBeNull()
  })
})
