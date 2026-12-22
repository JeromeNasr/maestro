import { evaluatePulse, pulseVerdict } from './innerPulse'

const taps = (bpm: number, n = 16, at = 1234) => Array.from({ length: n }, (_, i) => at + (i * 60000) / bpm)

describe('inner pulse', () => {
  it('reads a perfect continuation as no drift, whatever the delay before the first tap', () => {
    for (const at of [0, 90, 5000]) expect(evaluatePulse(taps(80, 16, at), 80)!.driftPct).toBeCloseTo(0)
  })
  it('tells speeding up from slowing down', () => {
    const fast = evaluatePulse(taps(84), 80)!
    expect(fast.driftPct).toBeCloseTo(5)
    expect(fast.ahead.at(-1)).toBeGreaterThan(0.5)
    expect(pulseVerdict(fast)).toContain('sped up')
    const slow = evaluatePulse(taps(76), 80)!
    expect(slow.driftPct).toBeCloseTo(-5)
    expect(pulseVerdict(slow)).toContain('slowed down')
  })
  it('a missed beat is not mistaken for a slower tempo', () => {
    const t = taps(80)
    t.splice(6, 1)
    expect(evaluatePulse(t, 80)!.driftPct).toBeCloseTo(0)
  })
  it('says nothing about too few taps', () => {
    expect(evaluatePulse(taps(80, 7), 80)).toBeNull()
  })
})
