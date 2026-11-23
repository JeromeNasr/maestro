import { TraceRecorder } from './traceRecorder'
import type { HandFrame } from '@/vision/types'
import type { GestureSnapshot, ConductingEvent } from '@/gesture/types'

const hand = (x: number, y: number) => ({ palm: { x, y }, confidence: 0.91234, landmarks: Array(21).fill({ x: 9, y: 9, z: 9 }) })
const frame = (t: number, right = true) => ({ timestampMs: t, source: 'camera', left: null, right: right ? hand(0.5123456, 0.25) : null }) as unknown as HandFrame
const snap = { state: 'conducting', bpm: 71.234 } as unknown as GestureSnapshot

describe('TraceRecorder', () => {
  it('keeps only the palm centre (rounded) and the decisions, never landmarks', () => {
    const t = new TraceRecorder()
    const beat = { type: 'beat', beatInBar: 2, confidence: 0.8123, intervalMs: 833.3, skipped: 0, usedForTempo: true } as unknown as ConductingEvent
    t.add(frame(1000), snap, [beat, { type: 'stroke-rejected', reason: 'too-small' } as unknown as ConductingEvent])
    const f = t.toFile('camera', { a: 1 }, new Date('2026-01-01T00:00:00Z'))
    expect(f.frames[0].r).toEqual([0.512, 0.25, 0.912])
    expect(f.frames[0].l).toBeNull()
    expect(f.frames[0].bpm).toBe(71.2)
    expect(f.frames[0].events).toEqual([
      { type: 'beat', beatInBar: 2, confidence: 0.812, intervalMs: 833, skipped: 0, usedForTempo: true },
      { type: 'stroke-rejected', reason: 'too-small' },
    ])
    expect(JSON.stringify(f.frames)).not.toContain('landmarks')
    expect(f.kind).toBe('tracking-trace')
  })
  it('drops frames older than the window', () => {
    const t = new TraceRecorder(1000)
    for (let ms = 0; ms <= 3000; ms += 100) t.add(frame(ms), snap, [])
    expect(t.toFile('demo', null).frames[0].t).toBeGreaterThanOrEqual(2000)
    expect(t.size).toBeLessThanOrEqual(11)
    t.clear()
    expect(t.size).toBe(0)
  })
})
