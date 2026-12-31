import { addRecord } from '@/analytics/historyStore'
import type { SessionRecord } from '@/analytics/types'
import type { AudioBackend } from '@/audio/backend'
import { AudioEngine, type AudioSnapshot } from '@/audio/engine'
import { Mixer, type MixerState } from '@/audio/mixer'
import { shapeExpression, expressionMode, type ExpressionMode } from '@/audio/expression'
import { applyTwist, twistInfo, type TwistId } from '@/audio/twist'
import { isUserPiece, userPieceBytes } from '@/library/userPiece'
import type { Score, ScoreTrack } from '@/audio/score'
import type { SequencerOptions, TempoGoal } from '@/audio/sequencer'
import type { GestureConfig, TimeSignature } from '@/config/gestureConfig'
import type { CueKind, GestureSnapshot, RejectReason } from '@/gesture/types'
import { createStore, type Store } from '@/lib/store'
import { DEFAULT_COMPOSITION_ID, getComposition } from '@/library/compositions'
import { selectedCompositionId } from '@/library/selection'
import type { Composition } from '@/library/types'
import type { CameraController } from '@/vision/camera'
import type { DetectorFactory } from '@/vision/detector'
import { VisionSession, type FrameScheduler } from '@/vision/visionSession'
import { ConductorBridge, quartersPerBeat, type TempoMode } from './conductorBridge'
import { GestureInput, type Processed } from './gestureInput'
import { gestureSettings } from '@/config/settings'
import { SessionRecorder } from './sessionRecorder'
import { PracticeTracker } from './practice'
import { WishGame } from './wishes'
import { TapTempo } from './tapTempo'
import { TraceRecorder } from './traceRecorder'
import { TakePlayer, TakeRecorder, type Take } from './encore'

export interface ConductingSessionDeps {
  createDetector: DetectorFactory
  createBackend: () => AudioBackend
  /** Loads and parses a composition's MIDI. Default: fetch(midiUrl) → parseMidi. */
  fetchScore?: (c: Composition) => Promise<Score>
  camera?: CameraController
  scheduler?: FrameScheduler
  now?: () => number
  setInterval?: (cb: () => void, ms: number) => unknown
  clearInterval?: (h: unknown) => void
  getConfig?: () => GestureConfig
  sequencer?: Partial<SequencerOptions>
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener'> & { hidden: boolean }
  /** Where finished performances are stored. Default: the persisted history. */
  saveRecord?: (r: SessionRecord) => void
  clock?: () => Date
}

export interface DemoSettings {
  bpm: number
  /** null = the left hand slowly waves up and down by itself. */
  leftLevel: number | null
  dropouts: boolean
  /** Left hand pose: null = natural open hand; 0 = fist; 1–4 = that many fingers with the thumb tucked (drives the finger mixer). */
  leftPose: number | null
  /** The synthetic right hand holds a baton. */
  baton: boolean
}

export interface StudioSnapshot {
  composition: Composition | null
  load: 'idle' | 'loading' | 'ready' | 'error'
  loadError: string | null
  tracks: ScoreTrack[]
  /** Changes with every score that is put on the stands: another piece, a twist, an encore. */
  scoreSeq: number
  /** Start was pressed and the orchestra is still loading. */
  starting: boolean
  timeSignature: TimeSignature
  /** Quarter notes the music moves with each beat of the hand (tempi in the audio engine are quarter notes a minute). */
  quartersPerBeat: number
  /** The joke being played on the score (see audio/twist.ts). */
  twist: TwistId
  tempoMode: TempoMode
  /** Fixed-tempo mode: percent of the score's own tempo. */
  fixedTempoPct: number
  /** The most recent beat (for the beat indicator); `seq` changes on every beat. */
  lastBeat: { seq: number; beatInBar: number; confidence: number; usedForTempo: boolean } | null
  /** The most recent stroke the recogniser saw but did not count, and why. Cleared by the next accepted beat. */
  lastReject: { seq: number; reason: RejectReason; direction: string; atMs: number } | null
  /** Short messages for the user (audio blocked, tab hidden, cue ignored…). */
  notice: string | null
  /** The just-finished performance, as recorded (null until one ends). */
  summary: SessionRecord | null
  /** Why a finished performance was not recorded, if applicable. */
  summaryNote: string | null
  /** Length in seconds of the last performance that can be heard again, or null. */
  encoreSec: number | null
  /** The orchestra is repeating that performance; hands, taps and sliders do not change it. */
  encore: boolean
  demo: DemoSettings
}

const DEFAULT_DEMO: DemoSettings = { bpm: 84, leftLevel: null, dropouts: true, leftPose: null, baton: false }

const defaultFetchScore = async (c: Composition): Promise<Score> => {
  if (!c.midiUrl) throw new Error(`“${c.title}” has no MIDI arrangement yet.`)
  const { parseMidi } = await import('@/audio/midi')
  if (isUserPiece(c.id)) {
    const data = userPieceBytes(c.id)
    if (!data) throw new Error('That file is no longer in memory (a reload clears it). Load it again from the Library.')
    return parseMidi(data, { title: c.title })
  }
  const res = await fetch(c.midiUrl)
  if (!res.ok) throw new Error(`Could not load ${c.midiUrl} (HTTP ${res.status}).`)
  return parseMidi(await res.arrayBuffer(), { title: c.title, overrides: c.sectionOverrides })
}

const perBeat = (c: Composition, pattern: TimeSignature) => (c.beatQuarters ?? 1) * quartersPerBeat(c.timeSignature, pattern)

/**
 * One conducting performance end to end:
 *   camera/demo → VisionSession → GestureInput (GestureEngine) → ConductorBridge → AudioEngine,
 * with the SessionRecorder watching. Owns every lifecycle (camera tracks, detector, audio graph, timers, listeners) and
 * guarantees they are released on `deactivate()` (leaving the Studio) — it never leaves the camera or audio running.
 */
export class ConductingSession {
  readonly vision: VisionSession
  readonly gesture: GestureInput
  readonly mixer = new Mixer()
  readonly store: Store<StudioSnapshot>
  /** Stable proxy of the (re-creatable) audio engine's state. */
  readonly audioStore: Store<AudioSnapshot>

  private audio: AudioEngine | null = null
  private score: Score | null = null
  /** The score as written; `score` is this plus the twist and the expressive shaping (when they are on). */
  private rawScore: Score | null = null
  private shapedWith: ExpressionMode = 'off'
  /** The twist `score` was made with; null = unknown (an encore's score), so it is made afresh for the next start. */
  private twistedWith: TwistId | null = 'none'
  private shuffles = 0
  private bridge: ConductorBridge
  private recorder = new SessionRecorder()
  private trace = new TraceRecorder()
  private tapper = new TapTempo()
  /** Tempo of the taps so far (null while there are too few) and how many taps there have been. */
  readonly taps = createStore<{ bpm: number | null; count: number }>({ bpm: null, count: 0 })
  private takes = new TakeRecorder()
  private take: Take | null = null
  private player: TakePlayer | null = null
  /** The listener's own mix, put back after an encore. */
  private mixBefore: MixerState | null = null
  /** Practice goals (see practice.ts). */
  readonly practice = new PracticeTracker()
  /** The game "The composer's wishes" (see wishes.ts). */
  readonly wishes = new WishGame()
  private active = false
  private loadToken = 0
  private beatSeq = 0
  private rejectSeq = 0
  private unsubs: (() => void)[] = []
  /** The start that is waiting for its instruments. Stop, another piece or leaving the page take it back. */
  private pending: object | null = null

  constructor(private deps: ConductingSessionDeps) {
    this.vision = new VisionSession({ createDetector: deps.createDetector, camera: deps.camera, scheduler: deps.scheduler, now: deps.now, getConfig: deps.getConfig, doc: deps.doc })
    this.gesture = new GestureInput(this.vision, deps.getConfig)
    const saved = getComposition(selectedCompositionId.get())
    const first = (saved?.status === 'available' ? saved : getComposition(DEFAULT_COMPOSITION_ID)) ?? null
    this.store = createStore<StudioSnapshot>({
      composition: first, load: 'idle', loadError: null, tracks: [], scoreSeq: 0, starting: false, timeSignature: first?.timeSignature ?? '4/4', quartersPerBeat: first ? perBeat(first, first.timeSignature) : 1, twist: 'none', tempoMode: 'follow', fixedTempoPct: 100,
      lastBeat: null, lastReject: null, notice: null, summary: null, summaryNote: null, encoreSec: null, encore: false, demo: DEFAULT_DEMO,
    })
    this.audioStore = createStore<AudioSnapshot>(new AudioEngine({ createBackend: deps.createBackend }).snapshot)
    this.bridge = new ConductorBridge(
      {
        setTargetBpm: (bpm) => this.conductTempo({ bpm }),
        setDynamicsLevel: (l) => this.conductLevel(l),
        // The hand-held fader writes to the SAME mixer the on-screen sliders use, so both always agree.
        setSectionVolume: (s, v) => {
          if (this.player) return
          this.mixer.setVolume(s, v)
          if (v > 0.02 && this.mixer.state.sections[s].muted) this.mixer.setMuted(s, false)
        },
      },
      { state: () => this.audio?.snapshot.transport ?? 'stopped', start: () => void this.start(true), pause: () => this.pause(), resume: () => this.resume(), stop: () => this.stop() },
      { quartersPerBeat: () => this.store.get().quartersPerBeat, tempoMode: () => this.store.get().tempoMode, onCue: (cue, applied) => this.onCue(cue, applied) },
    )
  }

  get snapshot(): StudioSnapshot {
    return this.store.get()
  }
  get audioSnapshot(): AudioSnapshot {
    return this.audioStore.get()
  }
  get gestureSnapshot(): GestureSnapshot {
    return this.gesture.store.get()
  }
  get transport() {
    return this.audio?.snapshot.transport ?? 'stopped'
  }

  // ───────────── lifecycle ─────────────

  activate() {
    if (this.active) return
    this.active = true
    const engine = new AudioEngine({ createBackend: this.deps.createBackend, mixer: this.mixer, sequencer: this.deps.sequencer, setInterval: this.deps.setInterval, clearInterval: this.deps.clearInterval })
    this.audio = engine
    this.audioStore.set(engine.snapshot)
    this.unsubs.push(
      engine.store.subscribe(() => {
        this.audioStore.set(engine.snapshot)
        this.gesture.setTransport(engine.snapshot.transport === 'playing' ? 'playing' : engine.snapshot.transport === 'paused' ? 'paused' : 'stopped')
        if (this.wishes.playing) this.feedWishes(engine.snapshot)
        if (engine.snapshot.status === 'error' && engine.snapshot.error) this.notify(engine.snapshot.error)
      }),
      engine.onFinished(() => this.onFinished()),
      engine.onTick((pos) => this.player?.reach(pos)),
      this.mixer.store.subscribe(() => {
        if (this.takes.active) this.takes.add({ pos: engine.livePosition, mix: this.mixer.state })
      }),
    )
    this.gesture.activate()
    this.unsubs.push(this.gesture.onProcessed((p) => this.onGesture(p)))
    const doc = this.deps.doc ?? (typeof document !== 'undefined' ? document : null)
    if (doc) {
      const onVis = () => {
        if (doc.hidden && this.transport === 'playing') {
          this.pause()
          this.notify('Paused because the tab was hidden (camera tracking pauses too). Resume when you are back.')
        }
      }
      doc.addEventListener('visibilitychange', onVis)
      this.unsubs.push(() => doc.removeEventListener('visibilitychange', onVis))
    }
    const c = this.store.get().composition
    if (c) void this.selectComposition(c.id)
  }

  /** Stop everything and release camera, detector, audio graph, timers and listeners. Reusable via activate(). */
  deactivate() {
    if (!this.active) return
    this.active = false
    this.loadToken++
    this.setPending(null)
    if (this.recorder.active) this.finishRecording(false)
    this.endEncore()
    this.unsubs.splice(0).forEach((u) => u())
    this.gesture.deactivate()
    this.vision.release()
    this.audio?.dispose()
    this.audio = null
    this.audioStore.set(new AudioEngine({ createBackend: this.deps.createBackend }).snapshot)
    this.patch({ lastBeat: null, lastReject: null })
  }

  // ───────────── composition & settings ─────────────

  async selectComposition(id: string): Promise<boolean> {
    const c = getComposition(id)
    if (!c || c.status !== 'available') return false
    this.stop()
    const token = ++this.loadToken
    this.take = null
    this.wishes.close()
    this.patch({ composition: c, load: 'loading', loadError: null, summary: null, summaryNote: null, encoreSec: null })
    try {
      const score = await (this.deps.fetchScore ?? defaultFetchScore)(c)
      if (token !== this.loadToken || !this.active) return false
      this.rawScore = score
      this.reshape()
      this.patch({ load: 'ready', timeSignature: c.timeSignature, quartersPerBeat: perBeat(c, c.timeSignature) })
      this.gesture.setTimeSignature(c.timeSignature)
      this.vision.setDemoTimeSignature(c.timeSignature)
      this.gesture.reset()
      return true
    } catch (e) {
      if (token !== this.loadToken) return false
      this.patch({ load: 'error', loadError: e instanceof Error ? e.message : 'The composition could not be loaded.', tracks: [] })
      return false
    }
  }

  /** Choose the conducting pattern (only while not playing). */
  setTimeSignature(ts: TimeSignature) {
    const c = this.store.get().composition
    if (!c || !c.conductingOptions.includes(ts) || this.transport === 'playing') return
    this.patch({ timeSignature: ts, quartersPerBeat: perBeat(c, ts) })
    this.gesture.setTimeSignature(ts)
    this.vision.setDemoTimeSignature(ts)
  }

  setTempoMode(mode: TempoMode) {
    this.patch({ tempoMode: mode })
    if (mode === 'fixed') this.applyFixedTempo()
  }
  setFixedTempoPct(pct: number) {
    this.patch({ fixedTempoPct: Math.max(50, Math.min(150, pct)) })
    this.applyFixedTempo()
  }
  private applyFixedTempo() {
    const s = this.store.get()
    if (s.tempoMode === 'fixed') this.conductTempo({ written: s.fixedTempoPct / 100 })
  }

  // ───────────── transport ─────────────

  /** Start (or restart) the piece. Must be called from a user gesture the first time (it initialises audio). */
  async start(fromCue = false, take: Take | null = null): Promise<boolean> {
    const audio = this.audio
    if (!audio || this.pending || !this.score || this.store.get().load !== 'ready') return false
    if (fromCue && !audio.ready) {
      this.notify('Audio is not enabled yet. Press Enable audio (or Start) once — browsers require a click.')
      return false
    }
    const mine = {}
    this.setPending(mine)
    const wanted = () => this.pending === mine && audio === this.audio && (!take || this.score === take.score)
    try {
      if (this.transport !== 'playing' && this.transport !== 'paused') {
        if (take) {
          if (this.score !== take.score) this.putOnStands(take.score)
          this.shapedWith = take.shapedWith
          this.twistedWith = null
        } else if (this.shapedWith !== expressionMode.get() || this.twistedWith !== this.store.get().twist || this.twistedWith === 'chairs') this.reshape()
      }
      await audio.init()
      // (preparing also ends without success when a twist or the expression changed the score meanwhile: then that one's orchestra is needed)
      let ready = false
      while (!ready) {
        if (!wanted() || audio.snapshot.status !== 'ready') return false
        ready = await audio.prepare()
      }
      if (!wanted()) return false
      if (this.transport === 'playing') return true
      this.gesture.reset()
      this.gesture.setTimeSignature(this.store.get().timeSignature)
      audio.resetTempo()
      if (take) {
        this.mixBefore = this.mixer.state
        this.player = new TakePlayer(take, { tempo: (t) => audio.setTempo(t), level: (l) => audio.setDynamicsLevel(l), mix: (m) => this.mixer.store.set(m) })
        this.player.begin()
        this.patch({ encore: true, summary: null, summaryNote: null, notice: null, lastBeat: null, lastReject: null })
        const ok = audio.play()
        if (!ok) this.endEncore()
        return ok
      }
      this.applyFixedTempo()
      this.patch({ summary: null, summaryNote: null, notice: null, lastBeat: null, lastReject: null })
      this.takes.begin(this.score, this.shapedWith, { tempo: audio.tempo, level: audio.snapshot.dynamicsLevel, mix: this.mixer.state })
      const c = this.store.get().composition!
      this.recorder.begin({ compositionId: c.id, compositionTitle: this.titleWithTwist(c.title), timeSignature: this.store.get().timeSignature, referenceBpm: this.score.referenceBpm, writtenBpm: this.score.referenceBpm / this.store.get().quartersPerBeat, startedAt: (this.deps.clock ?? (() => new Date()))() })
      const ok = audio.play()
      if (!ok) {
        this.recorder.finish({ playingSec: 0, completed: false })
        this.takes.finish(0)
      }
      return ok
    } finally {
      if (this.pending === mine) this.setPending(null)
    }
  }
  private setPending(p: object | null) {
    this.pending = p
    if (this.store.get().starting !== (p !== null)) this.patch({ starting: p !== null })
  }

  /** The orchestra plays the last performance again exactly as it was conducted. */
  async playEncore(): Promise<boolean> {
    if (!this.take || this.transport === 'playing' || this.transport === 'paused') return false
    return this.start(false, this.take)
  }
  private endEncore() {
    if (!this.player) return
    this.player = null
    if (this.mixBefore) this.mixer.store.set(this.mixBefore)
    this.mixBefore = null
    this.patch({ encore: false })
  }

  /** Play "The composer's wishes" with the music that is on, or start the piece for it. */
  async playWishes(): Promise<boolean> {
    if (this.player || !this.score) return false
    if (this.store.get().tempoMode === 'fixed') this.setTempoMode('follow')
    if (this.transport === 'paused') this.resume()
    else if (this.transport !== 'playing' && !(await this.start())) return false
    this.wishes.begin(this.score.referenceBpm, this.audio?.snapshot.elapsedSec ?? 0)
    return true
  }
  private feedWishes(a: AudioSnapshot) {
    if (a.transport === 'stopped' || a.transport === 'finished') this.wishes.stopped()
    else this.wishes.feed({ sec: a.elapsedSec, bpm: a.currentBpm, level: a.dynamicsLevel, demo: this.vision.store.get().source === 'demo' })
  }

  /** Where the music is right now (beats), for drawing. */
  get livePosition(): number {
    return this.audio?.livePosition ?? 0
  }

  // Every instruction the conductor gives goes through these two, so a performance can be repeated from them.
  private conductTempo(tempo: TempoGoal) {
    if (this.player || !this.audio) return
    this.audio.setTempo(tempo)
    if (this.takes.active) this.takes.add({ pos: this.audio.livePosition, tempo })
  }
  private conductLevel(level: number) {
    if (this.player || !this.audio) return
    const before = this.audio.snapshot.dynamicsLevel
    this.audio.setDynamicsLevel(level)
    const now = this.audio.snapshot.dynamicsLevel
    if (this.takes.active && now !== before) this.takes.add({ pos: this.audio.livePosition, level: now })
  }

  /** Enable audio without starting (lets hand cues start the piece later). Requires a user gesture. */
  async enableAudio(): Promise<boolean> {
    await this.audio?.init()
    if (this.audio?.snapshot.status !== 'ready') return false
    return this.audio.prepare()
  }

  pause() {
    if (this.transport !== 'playing') return
    this.audio?.pause()
    this.recorder.gap()
  }
  resume() {
    if (this.transport !== 'paused') return
    this.audio?.resume()
  }
  /** Immediate stop, also of a start that is still loading; records the performance if it was long enough. */
  stop() {
    this.setPending(null)
    const audio = this.audio
    if (!audio) return
    const t = this.transport
    if (t === 'stopped' && !this.recorder.active) return
    const playing = audio.snapshot.elapsedSec
    audio.stop()
    this.endEncore()
    if (this.recorder.active) this.finishRecording(false, playing)
  }
  /** Stop, and return tempo, mix and conducting state to their starting values. */
  reset() {
    this.stop()
    this.audio?.reset()
    this.gesture.reset()
    this.patch({ summary: null, summaryNote: null, notice: null, lastBeat: null, lastReject: null, tempoMode: 'follow', fixedTempoPct: 100 })
  }

  dismissSummary() {
    this.patch({ summary: null, summaryNote: null })
  }
  dismissNotice() {
    this.patch({ notice: null })
  }

  // ───────────── demo conductor ─────────────

  startDemo() {
    const d = this.store.get().demo
    this.vision.startDemo({ bpm: d.bpm, leftLevel: d.leftLevel ?? 'wave', dropouts: d.dropouts, timeSignature: this.store.get().timeSignature, ...(d.leftPose !== null ? { leftPose: d.leftPose } : {}), baton: d.baton })
  }
  setDemoBpm(bpm: number) {
    const b = Math.max(40, Math.min(200, bpm))
    this.patch({ demo: { ...this.store.get().demo, bpm: b } })
    this.vision.setDemoBpm(b)
  }
  setDemoLeftLevel(level: number | null) {
    this.patch({ demo: { ...this.store.get().demo, leftLevel: level } })
    this.vision.setDemoLeftLevel(level ?? 'wave')
  }
  setDemoLeftPose(pose: number | null) {
    this.patch({ demo: { ...this.store.get().demo, leftPose: pose } })
    this.vision.setDemoLeftPose(pose ?? undefined)
  }
  setDemoBaton(on: boolean) {
    this.patch({ demo: { ...this.store.get().demo, baton: on } })
    this.vision.setDemoBaton(on)
  }
  setDemoDropouts(on: boolean) {
    this.patch({ demo: { ...this.store.get().demo, dropouts: on } })
    if (this.vision.store.get().source === 'demo') this.startDemo() // dropouts are fixed at start: restart the demo conductor
  }

  // ───────────── internals ─────────────

  /** The score being played (with expressive shaping), for the score view. */
  get loadedScore(): Score | null {
    return this.score
  }

  /** Switch expressive playback on or off. Takes effect at once when the music is stopped, otherwise at the next start. */
  setExpression(mode: ExpressionMode) {
    expressionMode.set(mode)
    if (!this.rawScore || this.transport === 'playing' || this.transport === 'paused') return
    this.reshape()
  }

  /** Play a joke on the score. Only while the music is stopped. */
  setTwist(twist: TwistId) {
    if (this.transport === 'playing' || this.transport === 'paused') return
    this.patch({ twist })
    this.reshape()
  }
  private titleWithTwist(title: string): string {
    const t = this.store.get().twist
    return t === 'none' ? title : `${title} (${twistInfo(t).label.toLowerCase()})`
  }

  private reshape() {
    if (!this.rawScore) return
    this.shapedWith = expressionMode.get()
    this.twistedWith = this.store.get().twist
    this.putOnStands(shapeExpression(applyTwist(this.rawScore, this.twistedWith, ++this.shuffles), this.shapedWith))
    this.applyFixedTempo()
  }
  private putOnStands(score: Score) {
    this.score = score
    this.audio?.load(score)
    this.patch({ tracks: score.tracks, scoreSeq: this.store.get().scoreSeq + 1 })
  }

  /**
   * Keyboard/mouse conducting: one tap per beat. From the third tap the tempo follows the taps (unless the tempo is fixed).
   * Returns the tempo, or null while there are too few taps.
   */
  tapBeat(nowMs: number = performance.now()): number | null {
    const bpm = this.tapper.tap(nowMs)
    this.taps.set((s) => ({ bpm, count: s.count + 1 }))
    if (bpm !== null && this.store.get().tempoMode === 'follow') this.conductTempo({ bpm: bpm * this.store.get().quartersPerBeat })
    return bpm
  }

  /** Set the loudness (0 = pianissimo … 1 = fortissimo) without the left hand. */
  setManualDynamics(level: number) {
    this.conductLevel(Math.min(1, Math.max(0, level)))
  }

  /** The last ~30 s of tracking as a file the user can save (no images), or null if nothing was tracked yet. */
  traceFile() {
    if (!this.trace.size) return null
    return this.trace.toFile(this.vision.store.get().source ?? 'unknown', (this.deps.getConfig ?? (() => gestureSettings.get()))())
  }

  private onGesture(p: Processed) {
    this.trace.add(p.frame, p.snapshot, p.events)
    this.practice.feed(p.events, p.snapshot)
    const playing = this.transport === 'playing'
    if (playing && this.recorder.active) {
      this.recorder.frame(p.snapshot, p.frame.source, p.frame.timestampMs)
      for (const e of p.events) if (e.type === 'beat') this.recorder.beat(e)
    }
    for (const e of p.events) {
      if (e.type === 'beat') this.patch({ lastBeat: { seq: ++this.beatSeq, beatInBar: e.beatInBar, confidence: e.confidence, usedForTempo: e.usedForTempo }, lastReject: null })
      else if (e.type === 'stroke-rejected') this.patch({ lastReject: { seq: ++this.rejectSeq, reason: e.reason, direction: e.direction, atMs: e.timestampMs } })
    }
    this.bridge.handle(p.events, p.snapshot)
  }

  private onCue(cue: CueKind, applied: boolean) {
    // (A start cue is acted on asynchronously and reports its own problems, e.g. "audio is not enabled yet".)
    if (!applied && cue === 'start') this.notify('Start cue ignored: the piece is already playing.')
  }

  private onFinished() {
    const sec = this.audio?.snapshot.elapsedSec ?? 0
    this.endEncore()
    if (this.recorder.active) this.finishRecording(true, sec)
  }

  private finishRecording(completed: boolean, playingSec = this.audio?.snapshot.elapsedSec ?? 0) {
    const rec = this.recorder.finish({ playingSec, completed })
    const take = this.takes.finish(playingSec)
    if (take) {
      this.take = take
      this.patch({ encoreSec: take.seconds })
    }
    if (!rec) {
      this.patch({ summary: null, summaryNote: playingSec > 0 ? 'Not recorded: the performance was too short (under 5 seconds) to say anything meaningful.' : null })
      return
    }
    ;(this.deps.saveRecord ?? addRecord)(rec)
    this.patch({ summary: rec, summaryNote: null })
  }

  notify(msg: string) {
    this.patch({ notice: msg })
  }
  private patch(p: Partial<StudioSnapshot>) {
    this.store.set((s) => ({ ...s, ...p }))
  }
}
