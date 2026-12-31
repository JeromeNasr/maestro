import type { InstrumentPreview } from '@/audio/instrumentPreview'
import { DEFAULT_GESTURE_CONFIG } from '@/config/gestureConfig'
import { DemoSource } from '@/vision/demoSource'
import { HandPipeline } from '@/vision/handPipeline'
import { laneBand } from './airField'
import { AirSession, bestEcho } from './airSession'
import { BEAT, LOOP_SEC } from './loop'
import { reviveLayers, savedLoop } from './savedLoop'

function rig() {
  const log: string[] = []
  const notes: { id: string; midi: number; when: number; seconds: number }[] = []
  const player = {
    now: 0, tick: () => void log.push('tick'), load: async (id: string) => void log.push(`load ${id}`), resume: async () => {}, stop: () => {}, close: () => log.push('close'),
    hold: (id: string, midi: number) => { log.push(`${id} ${midi}`); return { level() {}, bend(m: number) { log.push(`bend ${m.toFixed(1)}`) }, release() { log.push('off') } } },
    note: (id: string, midi: number, when: number, seconds: number) => { notes.push({ id, midi, when, seconds }); log.push(`hit ${id}`) },
  }
  return { log, notes, player, air: new AirSession(() => player as unknown as InstrumentPreview, () => 0.4, () => 0) }
}
/** Synthetic hands through the real landmark pipeline, as in the app. */
function hands(air: AirSession, right: (t: number) => { x: number; y: number }, sec: number) {
  const demo = new DemoSource({ dropouts: false, paths: { right }, visible: (side) => side === 'right' })
  const pipe = new HandPipeline({ getConfig: () => DEFAULT_GESTURE_CONFIG, getHandedness: () => ({ swap: true, verified: true, origin: 'calibration' }) as never })
  for (let t = 0; t < sec; t += 1 / 20) air.frame(pipe.process(demo.detect(t * 1000), t * 1000, 'demo'))
}

beforeEach(() => savedLoop.set([]))

describe('AirSession', () => {
  it('keeps the loop for next time, silent until asked, and hides it during the echo game', async () => {
    const layer = { key: 3, name: 'Tuba', notes: [{ id: 'tuba' as const, midi: 40, at: 0, seconds: 1, level: 0.4, hit: false }] }
    savedLoop.set([layer])
    const { air, log, notes, player } = rig()
    expect(air.store.get()).toMatchObject({ layers: [layer], looping: false })
    await air.enable()
    air.pass()
    expect(log).not.toContain('load tuba')
    expect(notes).toHaveLength(0)
    await air.loop(true)
    expect(log).toContain('load tuba')
    expect(notes.map((n) => n.id)).toEqual(['tuba'])
    air.startEcho()
    await Promise.resolve()
    player.now += LOOP_SEC + 1
    air.pass()
    expect(notes).toHaveLength(1)
    expect(air.store.get().layers).toHaveLength(1)
    air.setScale('five')
    await air.loop(true)
    air.setTune('ode')
    expect(air.store.get()).toMatchObject({ looping: false, layers: [layer] })
    air.setScale('five')
    await air.loop(false)
    const was = air.store.get().layers
    air.clearLoop()
    expect(savedLoop.get()).toEqual([])
    air.bringBack(was)
    expect(savedLoop.get()).toEqual([layer])
    air.close()
  })
  it('a damaged save is ignored, note by note', () => {
    expect(reviveLayers('x')).toEqual([])
    expect(reviveLayers([null, { name: 'A', notes: [{ id: 'kazoo' }, { id: 'tuba', midi: 40, at: 0, seconds: 1, level: 9, hit: false }] }])).toEqual([])
    expect(reviveLayers([{ name: 'A', notes: [{ id: 'tuba', midi: 40, at: 0, seconds: 1, level: 0.5, hit: false }, 7] }])[0].notes).toHaveLength(1)
  })
  it('traces positions and notes, never landmarks', async () => {
    const { air } = rig()
    expect(air.trace.toFile({})).toBeNull()
    await air.enable()
    hands(air, () => ({ x: 0.6, y: 0.5 }), 40)
    const f = air.trace.toFile({})!
    expect(f.seconds).toBeGreaterThan(29)
    expect(f.seconds).toBeLessThanOrEqual(30)
    expect(f.frames.at(-1)!.r).toHaveLength(4)
    expect(f.frames.at(-1)!.lane).not.toBeNull()
    expect(JSON.stringify(f)).not.toContain('landmarks')
    air.close()
  })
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
  it('two hands play two instruments, and sliding bends instead of starting again', async () => {
    const { air, log } = rig()
    air.setSecond('tuba')
    await air.enable()
    air.play(2, 0, 0)
    air.play(5, 0, 1)
    expect(log.filter((l) => /^(violins|tuba) \d/.test(l))).toEqual(['violins 64', 'tuba 48'])
    air.rest(1)
    expect([air.store.get().lane, air.store.get().lane2]).toEqual([2, null])
    air.rest()
    air.setSlide(true)
    log.length = 0
    const [a, b] = [laneBand(2), laneBand(3)]
    air.play(2, 0, 0, a.top + a.height / 2)
    air.play(3, 40, 0, b.top + b.height / 2)
    expect(log).toEqual(['violins 64', 'bend 67.0'])
  })
  it('records a layer: counted in, tidied, repeated for ever, and it can be removed', async () => {
    vi.useFakeTimers()
    const { air, player, notes, log } = rig()
    await air.enable()
    await air.record()
    const run = (sec: number, each?: (t: number) => void) => {
      const end = player.now + sec
      while (player.now < end - 1e-9) {
        player.now += 0.05
        each?.(player.now)
        air.pass()
      }
    }
    const start = 4 * BEAT + 0.1
    // Mi a little early for beat 1, Sol a little late for beat 3
    run(start + LOOP_SEC + 0.2, (t) => {
      const at = t - start
      air.play(at >= -0.06 && at < 1.2 ? 2 : at >= 2 * BEAT + 0.07 && at < 3 * BEAT ? 3 : null, t * 1000)
    })
    expect(log.filter((l) => l === 'tick').length).toBe(20) // 4 to count in and 16 while recording
    const s = air.store.get()
    expect(s.rec).toBeNull()
    expect(s.layers.map((l) => [l.name, l.notes.map((n) => [n.midi, +(n.at / BEAT).toFixed(2)])])).toEqual([['Violins', [[64, 0], [67, 2]]]])
    run(LOOP_SEC * 2)
    const first = notes.filter((n) => n.midi === 64).map((n) => n.when)
    expect(first.length).toBeGreaterThanOrEqual(3)
    expect(first[2] - first[1]).toBeCloseTo(LOOP_SEC, 5)
    air.removeLayer(s.layers[0].key)
    const before = notes.length
    run(LOOP_SEC)
    expect(notes.length).toBe(before)
    expect(air.store.get().beat).toBeNull()
    air.close()
    vi.useRealTimers()
  })
  it('records the note that the hand is holding when the recording is asked for', async () => {
    vi.useFakeTimers()
    const { air, player } = rig()
    await air.enable()
    air.play(4, 0) // an open hand always sounds, also while it waits
    await air.record()
    const end = 4 * BEAT + 0.1 + LOOP_SEC + 0.2
    while (player.now < end) {
      player.now += 0.05
      if (player.now > 4 * BEAT + 0.1 + 2 * BEAT) air.play(null, player.now * 1000)
      air.pass()
    }
    expect(air.store.get().layers[0].notes.map((n) => [n.midi, n.at])).toEqual([[69, 0]])
    air.close()
    vi.useRealTimers()
  })
  describe('while the instruments are still on their way', () => {
    /** Every `load` waits until `arrive()` is called; `fail` makes them fail. */
    function slow() {
      const r = rig()
      const waiting: (() => void)[] = []
      const net = { fail: false }
      r.player.load = (id: string) => new Promise<undefined>((ok, no) => {
        r.log.push(`load ${id}`)
        waiting.push(() => (net.fail ? no(new Error('404')) : ok(undefined)))
      })
      const arrive = async () => {
        for (let i = 0; i < 40; i++) {
          waiting.splice(0).forEach((f) => f())
          await Promise.resolve()
        }
      }
      return { ...r, net, arrive }
    }
    const tuba = { key: 3, name: 'Tuba', notes: [{ id: 'tuba' as const, midi: 40, at: 0, seconds: 1, level: 0.4, hit: false }] }

    it('a recording asked for begins, also when another instrument is chosen meanwhile', async () => {
      const { air, arrive } = slow()
      void air.record()
      air.setVoice('flutes')
      await arrive()
      expect(air.store.get()).toMatchObject({ sound: 'ready', rec: 'count' })
      air.close()
    })
    it('so does the loop', async () => {
      savedLoop.set([tuba])
      const { air, arrive } = slow()
      void air.loop(true)
      air.setVoice('flutes')
      await arrive()
      expect(air.store.get()).toMatchObject({ sound: 'ready', looping: true })
      air.close()
    })
    it('and the echo game: one phrase, however often it is asked for', async () => {
      vi.useFakeTimers()
      const { air, arrive } = slow()
      air.startEcho()
      air.startEcho()
      air.setVoice('flutes')
      await arrive()
      expect(air.store.get().echo).toMatchObject({ phase: 'listen', length: 1 })
      air.close()
      vi.useRealTimers()
    })
    it('several impatient taps count once', async () => {
      const { air, arrive } = slow()
      const heard: boolean[] = []
      for (let i = 0; i < 4; i++) void air.enable().then((ok) => heard.push(ok))
      await arrive()
      expect(heard).toEqual([false, false, false, true])
      air.close()
    })
    it('but not when the player has turned to something else, and never twice', async () => {
      const { air, arrive } = slow()
      void air.record()
      air.startEcho()
      await arrive()
      expect(air.store.get().rec).toBeNull()
      expect(air.store.get().echo).not.toBeNull()
      air.setMode('melody')
      void air.record()
      air.dropRecording()
      await arrive()
      expect(air.store.get().rec).toBeNull()
      air.close()
    })
    it('a loop that cannot be loaded does not count on in silence', async () => {
      savedLoop.set([tuba])
      const { air, arrive, net } = slow()
      void air.enable()
      await arrive()
      air.setChords(true) // the clock runs
      await arrive()
      expect(air.store.get().beat).not.toBeUndefined()
      net.fail = true
      void air.loop(true)
      air.setChords(false)
      await arrive()
      expect(air.store.get()).toMatchObject({ sound: 'error', looping: false, beat: null })
      expect((air as unknown as { clock: unknown }).clock).toBeNull()
      air.close()
    })
  })
  it('echo: closing the hand or letting go of a key does not cut the note that is being shown', async () => {
    vi.useFakeTimers()
    const { air, log } = rig()
    air.startEcho()
    await vi.advanceTimersByTimeAsync(750)
    expect(air.store.get()).toMatchObject({ echo: { phase: 'listen' }, lane: 3 })
    log.length = 0
    air.rest()
    air.frame(null)
    air.play(1, 0)
    expect(log).toEqual([])
    expect(air.store.get().lane).toBe(3)
    await vi.advanceTimersByTimeAsync(600)
    expect(log).toEqual(['off']) // its own end
    expect(air.store.get()).toMatchObject({ echo: { phase: 'repeat' }, lane: null })
    air.close()
    vi.useRealTimers()
  })
  it('echo: listens, repeats, grows, remembers the best and ends on a wrong note', async () => {
    vi.useFakeTimers()
    const { air } = rig()
    air.startEcho()
    await vi.advanceTimersByTimeAsync(1300)
    let t = 0
    const hold = (lane: number) => { for (let i = 0; i < 12; i++) air.play(lane, (t += 60)) }
    const e = () => air.store.get().echo!
    expect(e()).toMatchObject({ phase: 'repeat', length: 1 })
    hold(3) // 0.4 of eight lanes
    expect(bestEcho.get()).toBe(1)
    await vi.advanceTimersByTimeAsync(2300)
    expect(e()).toMatchObject({ phase: 'repeat', length: 2, at: 0 })
    air.play(null, (t += 60))
    hold(7)
    expect(e().phase).toBe('lost')
    air.setScale('five')
    expect(air.store.get().echo).toBeNull()
    air.close()
    vi.useRealTimers()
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
