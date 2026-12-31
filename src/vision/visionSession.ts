import { DEFAULT_GESTURE_CONFIG, type GestureConfig, type TimeSignature } from '@/config/gestureConfig'
import { gestureSettings } from '@/config/settings'
import { createStore, type Store } from '@/lib/store'
import { CameraController } from './camera'
import { cameraErrorInfo, classifyCameraError, type CameraErrorInfo } from './cameraErrors'
import { BatonSession } from './batonSession'
import { HandKinematics } from './handKinematics'
import { CalibrationSession, calibrationStore, IDLE_CALIBRATION, type CalibrationState } from './calibration'
import { DemoSource, type DemoOptions } from './demoSource'
import type { DetectorFactory, HandDetector } from './detector'
import { clamp } from './geometry'
import { HandPipeline } from './handPipeline'
import { effectiveHandedness, type HandednessResolution } from './handedness'
import type { BatonSample, DetectionResult, FrameSource, HandFrame, SideTracking } from './types'

export type VisionStatus = 'idle' | 'requesting-permission' | 'loading-model' | 'running' | 'paused' | 'error'

export interface VisionSnapshot {
  status: VisionStatus
  source: FrameSource | null
  error: CameraErrorInfo | null
  delegate: 'GPU' | 'CPU' | null
  /** Set when MAESTRO changed delegate automatically (shown to the user). */
  delegateNote: string | null
  assetOrigin: 'local' | 'cdn' | 'test' | null
  videoSize: { width: number; height: number } | null
  /** Measured processing rate (frames/s) and mean inference time (ms). */
  fps: number
  inferenceMs: number
  left: SideTracking
  right: SideTracking
  confidence: number
  reliability: number
  handedness: HandednessResolution
  calibration: CalibrationState
}

export interface FrameScheduler {
  request(cb: (t: number) => void): number
  cancel(id: number): void
}

export interface VisionSessionDeps {
  createDetector: DetectorFactory
  camera?: CameraController
  scheduler?: FrameScheduler
  now?: () => number
  getConfig?: () => GestureConfig
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener'> & { hidden: boolean }
}

const NO_SIDE: SideTracking = { status: 'lost', confidence: 0, lostForMs: 0, presence: 0 }

export const IDLE_SNAPSHOT: VisionSnapshot = {
  status: 'idle', source: null, error: null, delegate: null, delegateNote: null, assetOrigin: null, videoSize: null, fps: 0, inferenceMs: 0,
  left: NO_SIDE, right: NO_SIDE, confidence: 0, reliability: 0,
  handedness: { swap: false, verified: false, origin: 'unverified-default' }, calibration: IDLE_CALIBRATION,
}
const DEMO_SIZE = { width: 640, height: 480 }
const UI_INTERVAL_MS = 100
/** A picture announced longer ago than this is no news (ms). */
const ANNOUNCED_MS = 500
/** If the GPU delegate averages slower than this per frame (software GL, weak iGPU), switch once to the CPU delegate. */
export const SLOW_GPU_MS = 80
const SLOW_GPU_MIN_SAMPLES = 15
/** A drastically slow delegate (software GL can take seconds per frame) is replaced after just a few frames. */
const VERY_SLOW_MS = 400
const VERY_SLOW_MIN_SAMPLES = 3

/** The detector's minimum confidence implied by the user's sensitivity slider (higher sensitivity → lower threshold). */
export const effectiveMinConfidence = (cfg: GestureConfig) => clamp(cfg.tracking.minDetectionConfidence / cfg.tracking.sensitivity, 0.2, 0.95)

/**
 * Owns everything with a lifecycle in the vision pipeline: camera stream, detector, frame loop, visibility
 * listener, calibration. React only *subscribes* (store + onFrame); it never drives the pipeline per frame.
 * Nothing is requested at construction; the camera is requested only by `startCamera()`.
 */
export class VisionSession {
  readonly store: Store<VisionSnapshot>
  private camera: CameraController
  private scheduler: FrameScheduler
  private now: () => number
  private getConfig: () => GestureConfig
  private doc: NonNullable<VisionSessionDeps['doc']> | null

  private video: HTMLVideoElement | null = null
  private detector: HandDetector | null = null
  private pipeline: HandPipeline
  private demo: DemoSource | null = null
  private demoStart = 0
  private calibration: CalibrationSession | null = null
  private frameListeners = new Set<(f: HandFrame | null) => void>()

  private gen = 0
  private rafId: number | null = null
  private lastVideoTime = -1
  private lastTs = 0
  /** The newest camera picture the browser has announced: when it was taken, and whether it has been looked at. */
  private picture: { announced: number; taken: number; seen: boolean } | null = null
  private lastStamp = -Infinity
  private rvfc: { el: HTMLVideoElement; id: number } | null = null
  private lastProcessed = 0
  private fps = 0
  private inferenceMs = 0
  private lastUi = 0
  private inferenceSamples = 0
  private inflight = false
  private delegateSwitchTried = false
  private unsubSettings: (() => void) | null = null
  private visibilityHandler: (() => void) | null = null
  private disposed = false

  /** Baton-tip (coloured marker) tracking; see BatonSession. */
  readonly baton: BatonSession
  private demoBatonKin = new HandKinematics()

  constructor(private deps: VisionSessionDeps) {
    this.camera = deps.camera ?? new CameraController()
    this.scheduler = deps.scheduler ?? { request: (cb) => requestAnimationFrame(cb), cancel: (id) => cancelAnimationFrame(id) }
    this.now = deps.now ?? (() => performance.now())
    this.getConfig = deps.getConfig ?? (() => gestureSettings.get() ?? DEFAULT_GESTURE_CONFIG)
    this.doc = deps.doc ?? (typeof document !== 'undefined' ? document : null)
    this.pipeline = new HandPipeline({ getConfig: this.getConfig, getHandedness: () => this.handedness() })
    this.baton = new BatonSession(this.getConfig)
    this.store = createStore<VisionSnapshot>({ ...IDLE_SNAPSHOT, handedness: this.handedness() })
    this.subscribeSettings()
  }

  /** Live sensitivity changes → detector thresholds; a manual left/right override shows immediately, even while idle. */
  private subscribeSettings() {
    if (this.unsubSettings || this.disposed) return
    this.unsubSettings = gestureSettings.subscribe(() => {
      this.detector?.setMinConfidence(effectiveMinConfidence(this.getConfig()))
      this.patch({ handedness: this.handedness() })
    })
  }

  // ───────────────────────── public API ─────────────────────────

  attachVideo(el: HTMLVideoElement | null) {
    this.stopFrameClock()
    this.video = el
    this.startFrameClock(el)
  }

  /**
   * Frames are stamped with the moment the camera captured them, not the moment our 60 Hz loop happened to notice them:
   * the loop adds up to 16 ms of random delay per frame, which shows up as jitter in every beat interval. Chrome reports
   * `captureTime` for camera streams; elsewhere it is the moment the picture was put on the screen.
   * The announcement is also the only way to tell pictures apart: the `currentTime` of a camera runs on between them, so a fast computer
   * used to look at every picture two to five times (60–144 Hz), and the hand seemed to stop and jump.
   */
  private startFrameClock(el: HTMLVideoElement | null) {
    if (!el || typeof el.requestVideoFrameCallback !== 'function') return
    const cb = (shown: number, meta: VideoFrameCallbackMetadata) => {
      this.picture = { announced: this.now(), taken: meta.captureTime ?? shown, seen: false }
      // A new camera frame exists NOW: start detecting it immediately instead of waiting for the next 60 Hz tick (saves up to
      // 16 ms of latency per frame and the polling). The loop's own tick stays as the fallback and skips frames already taken.
      const s = this.store.get()
      if (s.status === 'running' && s.source === 'camera' && !this.disposed) this.runFrame()
      if (this.rvfc?.el === el) this.rvfc.id = el.requestVideoFrameCallback(cb)
    }
    this.rvfc = { el, id: el.requestVideoFrameCallback(cb) }
  }
  private stopFrameClock() {
    if (this.rvfc && typeof this.rvfc.el.cancelVideoFrameCallback === 'function') this.rvfc.el.cancelVideoFrameCallback(this.rvfc.id)
    this.rvfc = null
    this.picture = null
  }

  /** Subscribe to every processed frame (used by the canvas overlay). `null` = cleared (stopped). */
  onFrame(cb: (f: HandFrame | null) => void): () => void {
    this.frameListeners.add(cb)
    return () => this.frameListeners.delete(cb)
  }

  /** Request camera permission and start real hand tracking. Must be called from an explicit user action. */
  async startCamera(): Promise<void> {
    if (this.disposed || !this.video) return
    this.subscribeSettings()
    const s = this.store.get().status
    if (s === 'requesting-permission' || s === 'loading-model' || s === 'running' || s === 'paused') return
    this.teardown()
    const gen = ++this.gen
    const video = this.video
    this.patch({ status: 'requesting-permission', source: 'camera', error: null, delegateNote: null })

    // Load the model while the permission prompt is open; discard it if the camera fails.
    const detectorP = this.deps.createDetector({ minConfidence: effectiveMinConfidence(this.getConfig()) })
    detectorP.catch(() => undefined)
    const discard = () => void detectorP.then((d) => d.close()).catch(() => undefined)

    let size: { width: number; height: number }
    try {
      const info = await this.camera.start(video, () => this.onTrackEnded(gen))
      size = { width: info.width, height: info.height }
    } catch (e) {
      discard()
      if (gen !== this.gen) return
      this.fail(classifyCameraError(e))
      return
    }
    if (gen !== this.gen) return discard()

    this.patch({ status: 'loading-model', videoSize: size })
    let detector: HandDetector
    try {
      detector = await detectorP
    } catch {
      if (gen !== this.gen) return
      this.camera.stop() // never leave the camera on without tracking
      this.fail({ kind: 'unknown', title: 'Hand-tracking model failed to load', message: 'The MediaPipe hand model or runtime could not be loaded (neither the local copy nor the CDN fallback). Check your connection, reload, or use demonstration mode.', canRetry: true })
      return
    }
    if (gen !== this.gen) return detector.close()

    this.detector = detector
    this.pipeline.reset()
    this.lastVideoTime = -1
    this.lastTs = 0
    this.lastStamp = -Infinity
    this.lastProcessed = 0
    this.inferenceSamples = 0
    this.inferenceMs = 0
    this.delegateSwitchTried = false
    this.attachVisibility()
    this.patch({ status: 'running', delegate: detector.delegate, assetOrigin: detector.assetOrigin })
    this.schedule()
  }

  /** Start the synthetic demonstration (no camera, no model). */
  startDemo(opts: Partial<DemoOptions> = {}) {
    if (this.disposed) return
    this.subscribeSettings()
    const s = this.store.get().status
    if (s === 'requesting-permission' || s === 'loading-model') return
    this.teardown()
    ++this.gen
    this.demo = new DemoSource(opts)
    this.demoStart = this.now()
    this.pipeline.reset()
    this.lastProcessed = 0
    this.attachVisibility()
    this.patch({ status: 'running', source: 'demo', error: null, videoSize: DEMO_SIZE, delegate: null, assetOrigin: null })
    this.schedule()
  }

  /** Live controls of the synthetic conductor (demonstration mode only). */
  setDemoBpm(bpm: number) {
    this.demo?.setBpm(bpm)
  }
  setDemoLeftLevel(level: number | 'wave') {
    this.demo?.setLeftLevel(level)
  }
  /** The synthetic right hand holds a baton (reports a synthetic tip). */
  setDemoBaton(on: boolean) {
    this.demo?.setBaton(on)
  }
  /** Left hand finger pose of the synthetic conductor: 0–4 fingers with the thumb tucked, or undefined for a natural open hand. */
  setDemoLeftPose(pose: number | undefined) {
    this.demo?.setLeftPose(pose)
  }
  setDemoTimeSignature(ts: TimeSignature) {
    this.demo?.setTimeSignature(ts)
  }

  /** Stop camera/demo and release everything. Idempotent. */
  stop() {
    this.gen++
    this.teardown()
    this.emit(null)
    this.patch({
      status: 'idle', source: null, error: null, delegate: null, delegateNote: null, assetOrigin: null, videoSize: null,
      fps: 0, inferenceMs: 0, left: NO_SIDE, right: NO_SIDE, confidence: 0, reliability: 0, calibration: IDLE_CALIBRATION,
    })
  }

  /**
   * Stop everything and detach from global settings, but stay reusable (used when the Studio unmounts; React StrictMode
   * mounts → unmounts → mounts again). Unlike dispose() the session can be started again afterwards.
   */
  release() {
    this.stop()
    this.unsubSettings?.()
    this.unsubSettings = null
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.stopFrameClock()
    this.gen++
    this.teardown()
    this.unsubSettings?.()
    this.unsubSettings = null
    this.frameListeners.clear()
  }

  startCalibration() {
    const s = this.store.get()
    if (s.status !== 'running' || s.source !== 'camera') return
    this.calibration = new CalibrationSession(this.getConfig().calibration)
    this.calibration.start(this.now())
    this.patch({ calibration: this.calibration.state })
  }

  /** Cancel an active calibration, or dismiss a finished/failed one. */
  cancelCalibration() {
    this.calibration?.cancel()
    this.calibration = null
    this.patch({ calibration: IDLE_CALIBRATION, handedness: this.handedness() })
  }

  clearCalibration() {
    calibrationStore.set(null)
    this.patch({ handedness: this.handedness() })
  }

  // ───────────────────────── internals ─────────────────────────

  private handedness(): HandednessResolution {
    const prov = this.calibration?.active ? this.calibration.provisionalSwap : null
    if (prov !== null && prov !== undefined) return { swap: prov, verified: true, origin: 'calibration' }
    return effectiveHandedness(this.getConfig().tracking.handednessMode, calibrationStore.get()?.handedness ?? null)
  }

  private patch(p: Partial<VisionSnapshot>) {
    this.store.set((prev) => ({ ...prev, ...p }))
  }

  private emit(f: HandFrame | null) {
    this.frameListeners.forEach((cb) => cb(f))
  }

  private schedule() {
    if (this.rafId === null) this.rafId = this.scheduler.request(this.loop)
  }

  private loop = () => {
    this.rafId = null
    if (this.store.get().status !== 'running') return
    this.runFrame()
    if (this.store.get().status === 'running') this.schedule()
  }

  private runFrame() {
    const now = this.now()
    const source = this.store.get().source!
    if (source === 'camera') {
      const v = this.video
      const d = this.detector
      // One frame in flight at a time: while the worker is busy, further ticks are dropped (the UI never waits for it).
      if (this.inflight || !v || !d || v.readyState < 2) return
      // (without announcements, or when they stop coming, the video's own clock has to do)
      const pic = this.picture && now - this.picture.announced < ANNOUNCED_MS ? this.picture : null
      if (pic ? pic.seen : v.currentTime === this.lastVideoTime) return
      this.lastVideoTime = v.currentTime
      if (pic) pic.seen = true
      // Time stamp for the gesture logic: when the picture was taken, if that is plausible, otherwise "now".
      const stamp = pic && pic.taken <= now && now - pic.taken < ANNOUNCED_MS ? pic.taken : now
      if (pic && stamp <= this.lastStamp) return // older than something already seen
      this.lastStamp = Math.max(stamp, this.lastStamp + 0.001)
      const ts = Math.max(now, this.lastTs + 1) // MediaPipe requires strictly increasing timestamps
      this.lastTs = ts
      // The baton tip is read from the SAME camera frame the hands are detected in, at capture time.
      const batonTip = this.baton.process(v, stamp)
      const fail = () => {
        this.teardown()
        this.fail({ kind: 'unknown', title: 'Hand tracking stopped', message: 'The hand-tracking model reported an error and was stopped. Press Enable camera to try again.', canRetry: true })
      }
      let res: DetectionResult | Promise<DetectionResult>
      try {
        res = d.detect(v, ts)
      } catch {
        fail()
        return
      }
      if (res instanceof Promise) {
        this.inflight = true
        const gen = this.gen
        res.then(
          (r) => {
            this.inflight = false
            // Ignore results that arrive after a stop / restart / detector swap. The frame keeps its CAPTURE time, so
            // velocities are not distorted by inference latency.
            if (gen !== this.gen || this.detector !== d || this.store.get().status !== 'running') return
            this.finishFrame(r, stamp, this.now() - now, 'camera', batonTip)
            // A slow model: the camera has gone on meanwhile, so take its newest picture now rather than at the next redraw.
            if (this.picture && !this.picture.seen && this.store.get().status === 'running') this.runFrame()
          },
          () => {
            this.inflight = false
            if (gen !== this.gen || this.detector !== d || this.store.get().status !== 'running') return
            fail()
          },
        )
        return
      }
      this.finishFrame(res, stamp, this.now() - now, 'camera', batonTip)
      return
    }
    const demoTip = this.demo!.batonTip(now - this.demoStart)
    if (this.demo!.hasBaton) this.baton.synthetic(demoTip !== null, now)
    this.finishFrame(this.demo!.detect(now - this.demoStart), now, 0, 'demo', demoTip ? this.demoBatonSample(demoTip, now) : null)
  }

  /** Everything after detection: pipeline, calibration, listeners, measured rates, throttled UI update. */
  private finishFrame(result: DetectionResult, now: number, inference: number, source: FrameSource, baton: BatonSample | null = null) {
    const frame = this.pipeline.process(result, now, source)
    if (baton) frame.baton = baton

    // Calibration consumes the same frames.
    if (this.calibration?.active) {
      const before = this.calibration.state.step
      const st = this.calibration.update(frame, now)
      if (st.step === 'complete' && st.profile) calibrationStore.set(st.profile)
      if (st.step !== before || st.step === 'idle') this.patch({ calibration: st, handedness: this.handedness() })
      else this.patch({ calibration: st })
    }
    this.emit(frame)

    // Measured rates (smoothed).
    if (this.lastProcessed) {
      const dt = now - this.lastProcessed
      if (dt > 0) this.fps = this.fps ? this.fps * 0.9 + (1000 / dt) * 0.1 : 1000 / dt
    }
    this.lastProcessed = now
    if (inference > 0) {
      this.inferenceMs = this.inferenceMs ? this.inferenceMs * 0.9 + inference * 0.1 : inference
      this.inferenceSamples++
      this.maybeDowngradeDelegate()
    }

    if (now - this.lastUi >= UI_INTERVAL_MS) {
      this.lastUi = now
      this.patch({
        left: frame.tracking.left, right: frame.tracking.right, confidence: frame.tracking.confidence,
        reliability: frame.tracking.reliability, fps: this.fps, inferenceMs: this.inferenceMs, handedness: this.handedness(),
      })
    }
  }

  /** One-shot: a persistently slow GPU delegate is replaced by the CPU delegate. Keeps running meanwhile. */
  private maybeDowngradeDelegate() {
    const d = this.detector
    if (!d || d.delegate !== 'GPU' || this.delegateSwitchTried) return
    const slow = this.inferenceSamples >= SLOW_GPU_MIN_SAMPLES && this.inferenceMs > SLOW_GPU_MS
    const verySlow = this.inferenceSamples >= VERY_SLOW_MIN_SAMPLES && this.inferenceMs > VERY_SLOW_MS
    if (!slow && !verySlow) return
    this.delegateSwitchTried = true
    const gen = this.gen
    this.deps
      .createDetector({ minConfidence: effectiveMinConfidence(this.getConfig()), delegate: 'CPU' })
      .then((cpu) => {
        if (gen !== this.gen || this.detector !== d) return cpu.close() // stopped or replaced meanwhile
        this.detector = cpu
        d.close()
        this.inferenceMs = 0
        this.inferenceSamples = 0
        this.patch({ delegate: cpu.delegate, delegateNote: `Switched to the CPU delegate because the GPU delegate was slow (${Math.round(this.store.get().inferenceMs)} ms/frame).` })
      })
      .catch(() => undefined) // keep the working GPU detector
  }

  private fail(info: CameraErrorInfo) {
    this.teardown()
    this.emit(null)
    this.patch({ status: 'error', error: info, delegate: null, assetOrigin: null, left: NO_SIDE, right: NO_SIDE, confidence: 0, calibration: IDLE_CALIBRATION })
  }

  private onTrackEnded(gen: number) {
    if (gen !== this.gen || this.disposed) return
    this.fail({ ...cameraErrorInfo('no-device'), title: 'Camera disconnected', message: 'The camera stopped providing video (it may have been unplugged or taken by another app). Reconnect it and press Enable camera, or use demonstration mode.' })
  }

  private attachVisibility() {
    if (!this.doc || this.visibilityHandler) return
    this.visibilityHandler = () => {
      const st = this.store.get().status
      if (this.doc!.hidden && st === 'running') {
        // Don't burn CPU/GPU in a background tab.
        if (this.rafId !== null) this.scheduler.cancel(this.rafId)
        this.rafId = null
        this.patch({ status: 'paused' })
      } else if (!this.doc!.hidden && st === 'paused') {
        this.pipeline.reset() // avoid a huge velocity from the time gap
        this.lastProcessed = 0
        this.lastVideoTime = -1
        this.patch({ status: 'running' })
        this.schedule()
      }
    }
    this.doc.addEventListener('visibilitychange', this.visibilityHandler)
  }

  /** Release everything that has a lifecycle (loop, listeners, camera, detector, demo, calibration). */
  private teardown() {
    if (this.rafId !== null) this.scheduler.cancel(this.rafId)
    this.rafId = null
    if (this.visibilityHandler) this.doc?.removeEventListener('visibilitychange', this.visibilityHandler)
    this.visibilityHandler = null
    this.inflight = false
    this.camera.stop()
    this.detector?.close()
    this.detector = null
    this.demo = null
    this.calibration?.cancel()
    this.calibration = null
    this.pipeline.reset()
    this.baton.reset()
    this.demoBatonKin.reset()
  }

  private demoBatonSample(tip: { x: number; y: number }, now: number): BatonSample {
    const k = this.demoBatonKin.update(tip, now)
    return { x: tip.x, y: tip.y, confidence: 0.95, area: 0.0006, velocity: k.velocity, speed: k.speed, timestampMs: now }
  }
}
