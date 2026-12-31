import { isLite } from '@/lib/perf'
import { createStore, type Store } from '@/lib/store'
import { SECTIONS, type SectionId } from '@/orchestra/sections'
import type { AudioBackend, BackendInfo } from './backend'
import { sectionBrightnessHz, sectionDynamicsGain, velocityScale } from './dynamics'
import { Mixer } from './mixer'
import { barAndBeat, barsOf, type Bar } from './bars'
import { instrumentsUsed, nominalDurationSec, sectionsUsed, type Score } from './score'
import type { InstrumentId } from './instruments'
import { Sequencer, type SequencerOptions, type TempoGoal } from './sequencer'

export type AudioStatus = 'uninitialized' | 'initializing' | 'ready' | 'error'
export type Transport = 'stopped' | 'playing' | 'paused' | 'finished'

export interface SampleStatus {
  state: 'idle' | 'loading' | 'ready'
  loaded: number
  total: number
  /** Instrument currently being fetched (for the progress label). */
  current: string
}

export interface AudioSnapshot {
  status: AudioStatus
  error: string | null
  transport: Transport
  loaded: { title: string; totalBeats: number; beatsPerBar: number; referenceBpm: number; nominalSec: number; sections: SectionId[]; instruments: InstrumentId[] } | null
  samples: SampleStatus
  positionBeats: number
  bar: number
  beatInBar: number
  /** 0–1 through the piece. */
  progress: number
  elapsedSec: number
  /** Tempo the music is heading to / actually playing (quarter-note BPM). */
  targetBpm: number | null
  currentBpm: number | null
  /** Tempo written for the passage being played, and whether that is what the orchestra follows (nobody has asked for another). */
  writtenBpm: number | null
  asWritten: boolean
  dynamicsLevel: number
  levels: Record<SectionId, number>
  backend: BackendInfo | null
  /** Notes dropped because the scheduler was too late to play them on time (0 on a healthy machine). */
  lateNotes: number
}

export interface EngineDeps {
  createBackend: () => AudioBackend
  setInterval?: (cb: () => void, ms: number) => unknown
  clearInterval?: (h: unknown) => void
  sequencer?: Partial<SequencerOptions>
  /** Supply a long-lived mixer (so its state survives engine re-creation). */
  mixer?: Mixer
  tickMs?: number
}

const ZERO_LEVELS = (): Record<SectionId, number> => Object.fromEntries(SECTIONS.map((s) => [s.id, 0])) as Record<SectionId, number>
/** How often the UI is told about position and levels (the music itself is scheduled every 25 ms regardless). */
const uiEveryMs = () => (isLite() ? 200 : 100)
const GAIN_RAMP_S = 0.12
const RESUME_GATE_DELAY_S = 0.08

/**
 * The audio engine: one object that owns the audio graph, the sequencer, the mixer and the clock. Independent of
 * React and of the gesture engine — the conductor bridge only calls `setTargetBpm`, `setDynamicsLevel` and the
 * transport methods. Audio starts only after `init()`, which must be called from a user gesture.
 */
export class AudioEngine {
  readonly store: Store<AudioSnapshot>
  readonly mixer: Mixer

  private backend: AudioBackend | null = null
  private seq: Sequencer | null = null
  private score: Score | null = null
  private bars: Bar[] = [{ number: 1, start: 0, length: 4, beat: 1 }]
  private timer: unknown = null
  /** Runs while paused so the meters fall to zero instead of freezing at their last reading. */
  private meterTimer: unknown = null
  private lastUi = -Infinity
  private level = 0.58
  private unsubMixer: (() => void) | null = null
  private disposed = false
  private initPromise: Promise<void> | null = null
  /** The orchestra being fetched, and for which score. */
  private preparing: { score: Score; cancel: AbortController; done: Promise<boolean> } | null = null
  private listeners = { finished: new Set<() => void>(), tick: new Set<(posBeats: number) => void>() }

  constructor(private deps: EngineDeps) {
    this.mixer = deps.mixer ?? new Mixer()
    this.store = createStore<AudioSnapshot>({
      status: 'uninitialized', error: null, transport: 'stopped', loaded: null, positionBeats: 0, bar: 1, beatInBar: 1, progress: 0,
      elapsedSec: 0, targetBpm: null, currentBpm: null, writtenBpm: null, asWritten: true, dynamicsLevel: this.level, levels: ZERO_LEVELS(), backend: null, lateNotes: 0, samples: { state: 'idle', loaded: 0, total: 0, current: '' },
    })
  }

  get snapshot(): AudioSnapshot {
    return this.store.get()
  }
  get ready(): boolean {
    return this.snapshot.status === 'ready'
  }
  /** Fires when the piece reaches its end on its own. */
  onFinished(cb: () => void): () => void {
    this.listeners.finished.add(cb)
    return () => this.listeners.finished.delete(cb)
  }

  /** Called on every scheduling step, before notes are placed, with the position of the music in beats. */
  onTick(cb: (posBeats: number) => void): () => void {
    this.listeners.tick.add(cb)
    return () => this.listeners.tick.delete(cb)
  }
  /** Where the music is at this very moment (beats). Cheap enough to ask on every drawn frame. */
  get livePosition(): number {
    return this.seq && this.backend ? this.seq.positionAt(this.backend.currentTime) : 0
  }

  // ───────────── lifecycle ─────────────

  /** Create the audio graph and start the context. Call from a click/keypress. Safe to call repeatedly; retries after an error. */
  init(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('Audio engine was disposed'))
    if (this.snapshot.status === 'ready') return Promise.resolve()
    if (this.initPromise) return this.initPromise
    this.patch({ status: 'initializing', error: null })
    this.initPromise = (async () => {
      let backend: AudioBackend | null = null
      try {
        backend = this.deps.createBackend()
        await backend.init()
        if (this.disposed) {
          backend.dispose()
          return
        }
        this.backend = backend
        this.unsubMixer = this.mixer.store.subscribe(() => this.applyGains(GAIN_RAMP_S))
        this.applyGains(0)
        this.patch({ status: 'ready', backend: backend.info })
      } catch (e) {
        backend?.dispose()
        this.backend = null
        this.patch({ status: 'error', error: e instanceof Error ? e.message : 'Audio could not be started' })
      } finally {
        this.initPromise = null
      }
    })()
    return this.initPromise
  }

  /** Stop everything and release the audio graph. Idempotent. */
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.preparing?.cancel.abort()
    this.stopTimer()
    this.stopMeterDecay()
    this.unsubMixer?.()
    this.unsubMixer = null
    this.backend?.silence()
    this.backend?.dispose()
    this.backend = null
    this.seq = null
    this.listeners.finished.clear()
    this.listeners.tick.clear()
    this.patch({ status: 'uninitialized', transport: 'stopped', backend: null, levels: ZERO_LEVELS(), currentBpm: null, targetBpm: null })
  }

  // ───────────── score & transport ─────────────

  load(score: Score) {
    if (this.snapshot.transport === 'playing') this.stop()
    this.preparing?.cancel.abort() // what the previous score still needed is not needed any more
    this.score = score
    this.bars = barsOf(score)
    this.seq = new Sequencer(score, this.deps.sequencer)
    this.patch({
      transport: 'stopped', ...this.beginning(), elapsedSec: 0,
      loaded: { title: score.title, totalBeats: score.totalBeats, beatsPerBar: score.beatsPerBar, referenceBpm: score.referenceBpm, nominalSec: nominalDurationSec(score), sections: sectionsUsed(score), instruments: instrumentsUsed(score) },
      samples: { state: 'idle', loaded: 0, total: 0, current: '' },
      ...this.tempi(),
    })
  }
  private beginning() {
    const { bar, beat } = barAndBeat(this.bars, 0)
    return { positionBeats: 0, bar, beatInBar: beat, progress: 0 }
  }
  private tempi() {
    const s = this.seq
    return { targetBpm: s?.targetBpm ?? null, currentBpm: s?.currentBpm ?? null, writtenBpm: s?.writtenBpm ?? null, asWritten: !s || ('written' in s.tempo && s.tempo.written === 1) }
  }

  /**
   * Make the loaded score playable: have the backend download/decode the sounds its instruments need. Safe to call repeatedly: a second
   * call waits for the first one, and instruments that are there already are skipped. Resolves false when that fails (with the error
   * state set) or when another score was loaded meanwhile.
   */
  prepare(): Promise<boolean> {
    const { backend, score, preparing } = this
    if (!backend || !score || this.disposed) return Promise.resolve(false)
    if (!backend.prepare) return Promise.resolve(true)
    if (preparing?.score === score) return preparing.done
    const cancel = new AbortController()
    const run = { score, cancel, done: this.fetchSounds(backend, score, cancel.signal, preparing?.done) }
    this.preparing = run
    void run.done.then(() => {
      if (this.preparing === run) this.preparing = null
    })
    return run.done
  }
  private async fetchSounds(backend: AudioBackend, score: Score, cancelled: AbortSignal, before?: Promise<boolean>): Promise<boolean> {
    const wanted = () => !cancelled.aborted && !this.disposed && this.backend === backend
    const show = (samples: SampleStatus) => {
      if (wanted()) this.patch({ samples })
    }
    show({ state: 'loading', loaded: 0, total: 0, current: '' })
    await before // files that are still arriving for the previous score are not asked for twice
    if (!wanted()) return false
    try {
      await backend.prepare!(instrumentsUsed(score), (p) => show({ state: 'loading', loaded: p.loaded, total: p.total, current: p.instrument }), cancelled)
    } catch (e) {
      if (wanted()) this.patch({ status: 'error', error: e instanceof Error ? e.message : 'The orchestra could not be loaded', samples: { state: 'idle', loaded: 0, total: 0, current: '' } })
      return false
    }
    if (!wanted()) return false
    this.patch({ backend: backend.info, samples: { state: 'ready', loaded: this.snapshot.samples.total, total: this.snapshot.samples.total, current: '' } })
    return true
  }

  /** Start from the beginning (or the current position after a stop). Returns false if audio is not ready or nothing is loaded. */
  play(): boolean {
    if (!this.backend || !this.seq || !this.ready) return false
    if (this.seq.state === 'playing') return true
    this.backend.wake?.()
    const now = this.backend.currentTime
    this.backend.unsilence(now)
    this.seq.play(now)
    this.patch({ transport: 'playing' })
    this.startTimer()
    this.tick()
    return true
  }

  pause() {
    if (!this.backend || !this.seq || this.seq.state !== 'playing') return
    this.seq.pause(this.backend.currentTime)
    this.backend.silence()
    this.stopTimer()
    this.refresh(true)
    this.patch({ transport: 'paused' })
    this.startMeterDecay()
  }

  resume(): boolean {
    if (!this.backend || !this.seq || this.seq.state !== 'paused') return false
    this.backend.wake?.()
    const now = this.backend.currentTime
    // Notes queued just before the pause have long since sounded or been cancelled; re-open the gate a moment after.
    this.stopMeterDecay()
    this.backend.unsilence(now + RESUME_GATE_DELAY_S)
    this.seq.play(now)
    this.patch({ transport: 'playing' })
    this.startTimer()
    return true
  }

  /** Immediate stop: silence, rewind to the start. Safe at any time. */
  stop() {
    this.stopTimer()
    this.stopMeterDecay()
    this.backend?.silence()
    this.seq?.stop()
    this.patch({ transport: 'stopped', ...this.beginning(), elapsedSec: 0, levels: ZERO_LEVELS() })
  }

  /** Stop and return the conductor tempo and mix to their starting values. */
  reset() {
    this.stop()
    this.seq?.resetTempo()
    this.mixer.reset()
    this.level = 0.58
    this.applyGains(0)
    this.patch({ ...this.tempi(), dynamicsLevel: this.level })
  }

  // ───────────── conductor inputs ─────────────

  /** Back to the written tempo at once (only sensible before the music starts). */
  resetTempo() {
    this.seq?.resetTempo()
    this.patch(this.tempi())
  }

  /** Who sets the speed: a conductor (quarter notes a minute) or the score, times a factor. The played tempo glides there; it never jumps. */
  setTempo(goal: TempoGoal) {
    if (!this.seq) return
    this.seq.setTempo(goal, this.backend?.currentTime ?? 0)
    this.patch({ targetBpm: this.seq.targetBpm, asWritten: this.tempi().asWritten })
  }
  setTargetBpm(bpm: number) {
    this.setTempo({ bpm })
  }
  get tempo(): TempoGoal {
    return this.seq?.tempo ?? { written: 1 }
  }

  /** Dynamics level 0 (pp) … 1 (ff). */
  setDynamicsLevel(level: number) {
    const l = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0))
    if (Math.abs(l - this.level) < 0.003) return
    this.level = l
    this.applyGains(GAIN_RAMP_S)
    this.patch({ dynamicsLevel: l })
  }

  // ───────────── scheduling loop ─────────────

  /** One scheduling step. Called by the timer; public so tests can drive it deterministically. */
  tick() {
    const backend = this.backend
    const seq = this.seq
    if (!backend || !seq || seq.state !== 'playing') return
    try {
      if (this.listeners.tick.size) {
        const pos = seq.positionAt(backend.currentTime)
        this.listeners.tick.forEach((cb) => cb(pos))
      }
      const vs = velocityScale(this.level)
      const state = seq.tick(backend.currentTime, (n) => backend.scheduleNote({ ...n, velocity: Math.min(1, n.velocity * vs) }))
      backend.pump()
      this.refresh(false)
      if (state === 'finished') {
        this.stopTimer()
        this.patch({ transport: 'finished' })
        this.listeners.finished.forEach((cb) => cb())
      }
    } catch (e) {
      this.stopTimer()
      backend.silence()
      this.patch({ status: 'error', error: e instanceof Error ? e.message : 'Playback failed', transport: 'stopped' })
    }
  }

  private refresh(force: boolean) {
    const backend = this.backend
    const seq = this.seq
    const score = this.score
    if (!backend || !seq || !score) return
    const now = backend.currentTime * 1000
    if (!force && now - this.lastUi < uiEveryMs()) return
    this.lastUi = now
    const pos = seq.positionAt(backend.currentTime)
    const { bar, beat } = barAndBeat(this.bars, pos)
    this.patch({
      positionBeats: pos, bar, beatInBar: beat, progress: Math.min(1, pos / score.totalBeats), elapsedSec: seq.elapsedPlayingSec,
      ...this.tempi(), levels: backend.getLevels(), lateNotes: seq.droppedLateNotes,
    })
  }

  private applyGains(rampSec: number) {
    const b = this.backend
    if (!b) return
    for (const { id } of SECTIONS) {
      b.setSectionGain(id, this.mixer.sectionGain(id) * sectionDynamicsGain(id, this.level), rampSec)
      b.setSectionBrightness(id, sectionBrightnessHz(id, this.level), rampSec)
    }
    b.setMasterGain(this.mixer.masterGain, rampSec)
  }

  private startTimer() {
    if (this.timer !== null) return
    const si = this.deps.setInterval ?? ((cb: () => void, ms: number) => setInterval(cb, ms))
    this.timer = si(() => this.tick(), this.deps.tickMs ?? 25)
  }
  /** While paused, keep publishing the (decaying) real output levels until every section is quiet. */
  private startMeterDecay() {
    if (this.meterTimer !== null) return
    const si = this.deps.setInterval ?? ((cb: () => void, ms: number) => setInterval(cb, ms))
    this.meterTimer = si(() => {
      this.refresh(true)
      if (Object.values(this.snapshot.levels).every((v) => v < 0.01)) this.stopMeterDecay()
    }, 100)
  }
  private stopMeterDecay() {
    if (this.meterTimer === null) return
    const ci = this.deps.clearInterval ?? ((h: unknown) => clearInterval(h as ReturnType<typeof setInterval>))
    ci(this.meterTimer)
    this.meterTimer = null
  }

  private stopTimer() {
    if (this.timer === null) return
    const ci = this.deps.clearInterval ?? ((h: unknown) => clearInterval(h as ReturnType<typeof setInterval>))
    ci(this.timer)
    this.timer = null
  }

  private patch(p: Partial<AudioSnapshot>) {
    this.store.set((s) => ({ ...s, ...p }))
  }
}

