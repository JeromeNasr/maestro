import type { InstrumentPreview } from '@/audio/instrumentPreview'
import { DEFAULT_GESTURE_CONFIG } from '@/config/gestureConfig'
import { DemoSource } from '@/vision/demoSource'
import { HandPipeline } from '@/vision/handPipeline'
import { laneBand } from './airField'
import { AirSession } from './airSession'

function rig() {
  const log: string[] = []
  const player = {
    now: 0, load: async (id: string) => void log.push(`load ${id}`), resume: async () => {}, stop: () => {}, close: () => log.push('close'),
    hold: (id: string, midi: number) => { log.push(`${id} ${midi}`); return { level() {}, release() { log.push('off') } } },
    note: (id: string) => log.push(`hit ${id}`),
  }
  return { log, air: new AirSession(() => player as unknown as InstrumentPreview) }
}
/** Synthetic hands through the real landmark pipeline, as in the app. */
function hands(air: AirSession, right: (t: number) => { x: number; y: number }, sec: number) {
  const demo = new DemoSource({ dropouts: false, paths: { right }, visible: (side) => side === 'right' })
  const pipe = new HandPipeline({ getConfig: () => DEFAULT_GESTURE_CONFIG, getHandedness: () => ({ swap: true, verified: true, origin: 'calibration' }) as never })
  for (let t = 0; t < sec; t += 1 / 20) air.frame(pipe.process(demo.detect(t * 1000), t * 1000, 'demo'))
}

describe('AirSession', () => {
  it('is silent until enabled, then an open hand climbs the ladder', async () => {
    const { air, log } = rig()
    hands(air, () => ({ x: 0.6, y: 0.5 }), 0.5)
    expect(log).toEqual([])
    await air.enable()
    hands(air, (t) => ({ x: 0.6, y: 0.8 - 0.15 * t }), 4)
    const notes = log.filter((l) => /^violins \d/.test(l)).map((l) => Number(l.split(' ')[1]))
    expect(notes.length).toBeGreaterThanOrEqual(6)
    expect(notes).toEqual([...notes].sort((a, b) => a - b))
    air.frame(null)
    expect(log[log.length - 1]).toBe('off')
    air.close()
    expect(log[log.length - 1]).toBe('close')
  })
  it('drums: falling hands hit the pad they are over', async () => {
    const { air, log } = rig()
    air.setMode('drums')
    await air.enable()
    hands(air, (t) => ({ x: 0.65, y: 0.5 - 0.15 * Math.cos(2 * Math.PI * 1.5 * t) }), 4)
    const hits = log.filter((l) => l.startsWith('hit'))
    expect(hits.length).toBeGreaterThanOrEqual(5)
    expect(hits.length).toBeLessThanOrEqual(7)
    expect(new Set(hits)).toEqual(new Set(['hit snareDrum']))
  })
  it('a tune is followed note by note', async () => {
    const { air } = rig()
    await air.enable()
    air.setTune('jacques')
    await vi.waitFor(() => expect(air.store.get().sound).toBe('ready'))
    let t = 0
    for (let i = 0; i < 200 && !air.store.get().tune!.done; i++) air.play(air.store.get().tune!.next, (t += 60))
    expect(air.store.get().tune).toMatchObject({ done: true, at: 14 })
    expect(laneBand(0).top).toBeGreaterThan(laneBand(7).top)
  })
})
