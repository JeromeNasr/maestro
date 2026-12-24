import { simulate } from '@/test/conductorSim'

/**
 * Real hands do not reach every beat of the pattern equally early: photographs of a hand, moved evenly at 90 BPM and read by the real model,
 * gave 767, 533, 767, 633 ms inside a bar, the same way in every bar. `lean` moves each beat of the bar by that part of a beat.
 */
const PT = [[0.6, 0.68], [0.45, 0.6], [0.74, 0.6], [0.6, 0.36]]
function uneven(bpmAt: (beat: number) => number, lean: number[], seconds: number) {
  const times: number[] = []
  let t = 0
  for (let b = 0; t < seconds + 3; b++) {
    times.push(t + (lean[b % 4] * 60) / bpmAt(b))
    t += 60 / bpmAt(b)
  }
  return (sec: number) => {
    let i = times.findIndex((x) => x > sec)
    if (i < 1) i = 1
    const u = Math.max(0, Math.min(1, (sec - times[i - 1]) / (times[i] - times[i - 1])))
    const [a, b] = [PT[(i - 1) % 4], PT[i % 4]]
    const s = u * u * (3 - 2 * u)
    return { x: a[0] + (b[0] - a[0]) * s, y: a[1] + (b[1] - a[1]) * s - 0.05 * Math.sin(Math.PI * u) }
  }
}
const LEANS = [[0, 0, 0, 0], [0.08, -0.06, 0.08, -0.04], [0.1, -0.1, 0.08, -0.06], [-0.08, 0.1, 0, 0.08]]

describe('a conductor whose beats lean, the same way in every bar', () => {
  it.each([8, 12, 30])('at %i pictures a second: the tempo is right, and follows both faster and slower', (fps) => {
    const report: string[] = []
    let worst = 0
    let slowest = 0
    for (const lean of LEANS) {
      for (const [from, to] of [[90, 90], [100, 60], [60, 100], [75, 110], [110, 75]]) {
        const change = (24 * 60) / from
        const seconds = change + (32 * 60) / to
        const r = simulate({ demo: { paths: { right: uneven((b) => (b < 24 ? from : to), lean, seconds) }, visible: (side) => side === 'right' }, seconds, fps })
        const after = r.snapshots.map((s, i) => ({ t: i / fps, bpm: s.bpm })).filter((s) => s.t > change)
        const bad = after.filter((s) => s.bpm === null || Math.abs(s.bpm - to) / to > 0.07)
        const beats = bad.length ? ((bad[bad.length - 1].t - change) * to) / 60 : 0
        const end = after.filter((s) => s.t > seconds - 6)
        const err = end.reduce((a, s) => a + Math.abs((s.bpm ?? 0) - to), 0) / end.length
        report.push(`${fps} fps lean ${lean} ${from}->${to}: settled after ${beats.toFixed(1)} beats, error ${err.toFixed(1)}`)
        worst = Math.max(worst, err / to)
        if (from !== to) slowest = Math.max(slowest, beats)
      }
    }
    expect(worst, report.join('\n')).toBeLessThan(0.05)
    expect(slowest, report.join('\n')).toBeLessThan(16)
  })
})
