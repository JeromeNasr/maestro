import type { GestureConfig, TimeSignature } from '@/config/gestureConfig'
import type { CalibrationProfile } from '@/vision/calibration'
import type { HandFrame, TrackedHand } from '@/vision/types'
import { CueDetector, type TransportHint } from './cueDetector'
import { directionName, type V2 } from './directions'
import { DynamicsTracker } from './dynamicsTracker'
import { MixerGesture } from './mixerGesture'
import type { VerticalRange } from './handLevel'
import { PatternTracker } from './patternTracker'
import { StrokeSegmenter, type StrokeCandidate } from './strokeSegmenter'
import { TempoEstimator } from './tempoEstimator'
import type { BeatEvent, ConductingEvent, ConductingState, CueProgress, EngineStats, GestureSnapshot, RejectReason } from './types'

/** How far two neighbouring pairs of beats may differ and still be one tempo. */
const PAIR_RATIO = 1.18
/** Two hands in view together for this long are really two hands, not one hand detected twice. */
const TWO_HANDS_MS = 600
const BEATS: Record<TimeSignature, number> = { '2/4': 2, '3/4': 3, '4/4': 4 }

export interface EngineDeps {
  getConfig: () => GestureConfig
  /** Calibration result, if any (vertical ranges are used for dynamics and cues). */
  getCalibration?: () => CalibrationProfile | null
}

export function rangesFromProfile(p: CalibrationProfile | null | undefined): { left: VerticalRange | null; right: VerticalRange | null } {
  const conv = (r: CalibrationProfile['ranges']['left']): VerticalRange | null => (r ? { highY: r.minY, lowY: r.maxY } : null)
  return { left: conv(p?.ranges.left ?? null), right: conv(p?.ranges.right ?? null) }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const emptyStats = (): EngineStats => ({ beatsAccepted: 0, offPattern: 0, tooSoon: 0, ignored: 0, skippedBeats: 0, resyncs: 0 })

/**
 * The conducting gesture engine. Input: processed hand frames (display space, smoothed, with kinematics). Output:
 * structured conducting events (beats, tempo, dynamics, cues, state) and a per-frame snapshot. No React, no DOM, no
 * timers: time comes only from the frames, so it is deterministic and testable with synthetic trajectories.
 *
 * RIGHT hand → strokes → pattern state → beats → tempo.   LEFT hand → height → dynamics.   BOTH hands → cues.
 * The two hands never influence each other's responsibilities (cues are the only joint gesture).
 */
export class GestureEngine {
  private segmenter: StrokeSegmenter
  private pattern: PatternTracker
  private tempo: TempoEstimator
  private dynamics: DynamicsTracker
  private cues = new CueDetector()
  private mixer = new MixerGesture()

  private transport: TransportHint = 'stopped'
  private aspect = 4 / 3
  private handSize: number | null = null
  private rightLastSeenMs: number | null = null
  /** A right hand has been seen since the last reset: after that, a lone left hand is the dynamics hand again, not a beat hand. */
  /** Two hands have really been seen together, so each has its own job from now on (see `loneHand`). */
  private twoHands = false
  private togetherMs = 0
  /** The last real (measured) sample given to the stroke segmenter, for carrying a stroke through a dropped detection. */
  private lastFed: { pos: V2; vel: V2; t: number } | null = null
  /** The beat is currently read from the baton tip rather than the palm. */
  private batonActive = false
  /** Tempo implied by a beat that is overdue (see `overdueTempo`); null while beats arrive on time. */
  private overdueBpm: number | null = null
  /** Frames stopped arriving (the page was busy, the tab was throttled) since the last beat: a gap is then not a slowdown. */
  private stalledSinceBeat = false
  private prevFrameMs: number | null = null
  private lastBeat: { tMs: number; detectedMs: number; beatInBar: number; confidence: number } | null = null
  private beatCount = 0
  /** Consecutive accepted, in-order beats; an off-pattern stroke or a long gap breaks it. */
  private chain = 0
  private pendingTempo: { tMs: number; skipped: number }[] = []
  /** The latest strokes of ANY size (accepted or not): evidence of a regular small gesture, see `adaptiveThresholds`. */
  private recentStrokes: { amplitude: number; peakSpeed: number; ictusMs: number }[] = []
  /** Ictus times (and inferred gaps) of the current chain, for the regularity check. */
  private chainBeats: { tMs: number; skipped: number }[] = []
  private bar = 0
  private state: ConductingState = 'no-hand'
  private stats = emptyStats()
  private lastDynMark: string | null = null
  private lastDynTrend: string | null = null
  private cueProgress: CueProgress = { cue: null, progress: 0 }
  private lastFrame: HandFrame | null = null
  private snapshotCache: GestureSnapshot | null = null

  constructor(private deps: EngineDeps) {
    const cfg = deps.getConfig()
    this.segmenter = new StrokeSegmenter(this.segParams(cfg))
    this.pattern = new PatternTracker(cfg.timeSignature, this.patternParams(cfg))
    this.tempo = new TempoEstimator(cfg.tempo, BEATS[cfg.timeSignature])
    this.dynamics = new DynamicsTracker(cfg.dynamics)
  }

  // ───────────── control ─────────────

  setTimeSignature(ts: TimeSignature) {
    this.pattern.setTimeSignature(ts)
    this.tempo.setBeatsPerBar(BEATS[ts])
  }
  /** Image width/height, so horizontal and vertical movement are compared in the same units. */
  setAspect(aspect: number) {
    if (aspect > 0.2 && aspect < 5) this.aspect = aspect
  }
  /** What the music is doing; decides which cue a pose means. */
  setTransport(t: TransportHint) {
    this.transport = t
  }
  reset() {
    this.segmenter.abort()
    this.pattern.reset()
    this.tempo.reset()
    this.dynamics.reset()
    this.cues.reset()
    this.mixer.reset()
    this.handSize = null
    this.rightLastSeenMs = null
    this.twoHands = false
    this.togetherMs = 0
    this.lastFed = null
    this.batonActive = false
    this.overdueBpm = null
    this.stalledSinceBeat = false
    this.prevFrameMs = null
    this.lastBeat = null
    this.beatCount = 0
    this.chain = 0
    this.pendingTempo = []
    this.chainBeats = []
    this.recentStrokes = []
    this.bar = 0
    this.state = 'no-hand'
    this.stats = emptyStats()
    this.lastDynMark = null
    this.lastDynTrend = null
    this.cueProgress = { cue: null, progress: 0 }
    this.lastFrame = null
    this.snapshotCache = null
  }

  // ───────────── per-frame processing ─────────────

  process(frame: HandFrame): ConductingEvent[] {
    const cfg = this.deps.getConfig()
    this.segmenter.setParams(this.segParams(cfg))
    this.pattern.setParams(this.patternParams(cfg))
    this.tempo.setConfig(cfg.tempo)
    this.dynamics.setConfig(cfg.dynamics)

    const events: ConductingEvent[] = []
    const t = frame.timestampMs
    this.lastFrame = frame
    const ranges = rangesFromProfile(this.deps.getCalibration?.())

    // The beat hand: the right hand — or, when it is the only hand in view, that hand (see BeatConfig.loneHandConducts).
    if (frame.right?.status === 'tracking' && frame.left?.status === 'tracking' && this.prevFrameMs !== null) {
      this.togetherMs += Math.min(200, t - this.prevFrameMs)
      if (this.togetherMs >= TWO_HANDS_MS) this.twoHands = true
    }
    // The baton tip, when it is being tracked and the user asked for it, IS the beat hand: it travels further than the palm
    // (a lever arm), so its strokes are bigger and clearer, and it is still there when a fist round the baton confuses the
    // hand model. Switching between tip and palm changes the coordinates, so a stroke in progress is dropped at the switch.
    const tip = cfg.baton.enabled && cfg.baton.useForBeats && frame.baton && frame.baton.confidence >= 0.45 ? frame.baton : null
    const usingTip = tip !== null
    if (usingTip !== this.batonActive) this.segmenter.abort()
    this.batonActive = usingTip
    if (usingTip) this.twoHands = true
    const lone = usingTip ? null : this.loneHand(frame, cfg)
    this.right(usingTip ? this.batonAsHand(frame, tip!) : (lone ?? frame.right), t, cfg, events)
    if (this.prevFrameMs !== null && t - this.prevFrameMs > 300) this.stalledSinceBeat = true
    this.prevFrameMs = t
    if (events.some((e) => e.type === 'beat')) {
      this.overdueBpm = null
      this.stalledSinceBeat = false
    }
    else this.overdueTempo(frame, lone, t, events)

    // The finger mixer takes the left hand: while a section is in it (or a pose is being held to grab one), ordinary dynamics
    // and the two-hands cues are paused, so one hand never does two jobs at once.
    const mixEvents = this.mixer.update(frame.left, t, ranges.left, this.aspect, cfg.mixer, cfg.dynamics)
    events.push(...mixEvents)
    const mixerBusy = this.mixer.busy
    const before = this.dynamics.reading
    const dyn = this.dynamics.update(mixerBusy || (lone && this.chain >= 2) ? null : frame.left, t, ranges.left)
    if (dyn.mark !== this.lastDynMark || dyn.trend !== this.lastDynTrend) {
      if (this.lastDynMark !== null || dyn.mark !== before.mark || dyn.trend !== 'steady') {
        events.push({ type: 'dynamics', timestampMs: t, level: dyn.level, mark: dyn.mark, trend: dyn.trend })
      }
      this.lastDynMark = dyn.mark
      this.lastDynTrend = dyn.trend
    }

    const cue = this.cues.update(mixerBusy ? { ...frame, left: null } : frame, this.transport, cfg.cues, cfg.dynamics, ranges)
    this.cueProgress = cue.progress
    if (cue.cue) events.push({ type: 'cue', timestampMs: t, cue: cue.cue.kind, source: cue.cue.source })

    this.updateState(t, frame, events)
    this.snapshotCache = null
    return events
  }

  get snapshot(): GestureSnapshot {
    if (this.snapshotCache) return this.snapshotCache
    const f = this.lastFrame
    const tempo = this.tempo.state
    const snap: GestureSnapshot = {
      timestampMs: f?.timestampMs ?? 0,
      state: this.state,
      timeSignature: this.pattern.timeSignature,
      beatInBar: this.lastBeat?.beatInBar ?? null,
      expectedBeat: this.pattern.expectedBeat,
      bpm: tempo?.bpm ?? null,
      rawBpm: tempo?.rawBpm ?? null,
      tempoStability: tempo?.stability ?? null,
      lastBeatConfidence: this.lastBeat?.confidence ?? null,
      dynamics: this.dynamics.reading,
      rightPresent: f?.right?.status === 'tracking',
      leftPresent: f?.left?.status === 'tracking',
      rightConfidence: f?.right?.confidence ?? 0,
      leftConfidence: f?.left?.confidence ?? 0,
      cue: this.cueProgress,
      mixer: this.mixer.reading,
      stats: { ...this.stats },
    }
    this.snapshotCache = snap
    return snap
  }

  /**
   * Slowing down must be heard before the slow beat has even finished. When a beat is very late (more than 2.5 beats'
   * time since the last one, so not a single missed beat), the music is already slower than the tempo we hold, so the implied tempo — one beat per time
   * elapsed — is published as the beats keep not arriving. It never goes below 70 % of the held tempo (a conductor who just
   * stops should not make the orchestra grind to a halt) and the next real beat takes over as usual.
   */
  private overdueTempo(frame: HandFrame, lone: TrackedHand | null, t: number, events: ConductingEvent[]) {
    const tempo = this.tempo.state
    const interval = this.tempo.intervalMs
    if (!tempo || !interval || !this.lastBeat || this.chain < 4 || this.stalledSinceBeat) return
    if (!(lone ?? frame.right) || (lone ?? frame.right)?.status !== 'tracking') return
    const elapsed = t - this.lastBeat.tMs
    if (elapsed <= 2.5 * interval) return // one missed beat (2×) is normal and handled by the pattern tracker
    const implied = Math.max(0.7 * tempo.bpm, 60000 / elapsed)
    if (implied >= tempo.bpm || (this.overdueBpm !== null && Math.abs(implied - this.overdueBpm) / this.overdueBpm < 0.03)) return
    this.overdueBpm = implied
    events.push({ type: 'tempo', timestampMs: t, bpm: implied, rawBpm: implied, stability: tempo.stability ?? 0 })
  }

  /** The tip as a "hand" for the stroke logic: position and velocity of the tip, scaled by the real hand's size. */
  private batonAsHand(frame: HandFrame, tip: NonNullable<HandFrame['baton']>): TrackedHand {
    const base = frame.right ?? frame.left
    const handSize = base?.handSize ?? this.handSize ?? 0.1
    return {
      side: 'right', status: 'tracking', landmarks: base?.landmarks ?? [], wrist: base?.wrist ?? { x: tip.x, y: tip.y, z: 0 }, palm: { x: tip.x, y: tip.y },
      fingertips: [], handSize, confidence: tip.confidence,
      kinematics: { velocity: tip.velocity, acceleration: { x: 0, y: 0 }, speed: tip.speed, direction: tip.speed >= 0.05 ? Math.atan2(tip.velocity.y, tip.velocity.x) : null },
      labelSource: 'tracked', handednessVerified: true,
    }
  }

  /**
   * The hand that conducts when it is the only one: whichever side it is taken for. The model sometimes calls a single hand "right" for a
   * moment and "left" from then on, so having seen a right hand proves nothing; having seen two hands together does. While it beats, its
   * height is not read as loudness.
   */
  private loneHand(frame: HandFrame, cfg: GestureConfig): TrackedHand | null {
    if (!cfg.beat.loneHandConducts || this.twoHands || frame.right || this.mixer.busy) return null
    return frame.left?.status === 'tracking' ? frame.left : null
  }

  // ───────────── right hand: strokes → beats → tempo ─────────────

  private right(hand: TrackedHand | null, t: number, cfg: GestureConfig, events: ConductingEvent[]) {
    if (!hand || hand.status !== 'tracking') {
      // A frame or two in which the detector lost the hand (common on fast strokes: motion blur) must not cost a beat. While the
      // hand is only 'held', the stroke is carried on along its last velocity (a frozen pose would read as a STOP, which is
      // why the raw held pose is never used). Past ~200 ms, or when the hand is really gone, the stroke is dropped; the
      // pattern/tempo state is kept for a while so a brief loss is harmless.
      const f = this.lastFed
      if (hand && hand.status === 'holding' && f && this.segmenter.active && t - f.t <= 200) {
        const dt = (t - f.t) / 1000
        const stroke = this.segmenter.update({ tMs: t, pos: { x: f.pos.x + f.vel.x * dt, y: f.pos.y + f.vel.y * dt }, vel: f.vel })
        if (stroke) this.evaluate(stroke, hand, t, cfg, events)
        return
      }
      this.segmenter.abort()
      return
    }
    // Resume after a gap: a long gap forgets the pattern position (and the tempo chain), a short one does not.
    if (this.rightLastSeenMs !== null) {
      const gap = t - this.rightLastSeenMs
      const interval = this.tempo.intervalMs ?? 0
      if (gap > Math.max(cfg.beat.patternResetGapMs, 2.5 * interval)) {
        this.pattern.reset()
        this.breakChain()
      } else if (gap > Math.max(300, 0.6 * interval)) {
        // (a gap of a few frames — dropped detections — keeps the beat chain; only a real absence breaks it)
        this.breakChain()
      }
    }
    this.rightLastSeenMs = t

    this.handSize = this.handSize === null ? hand.handSize : this.handSize + 0.2 * (hand.handSize - this.handSize)
    const hs = Math.max(0.03, this.handSize)
    const pos: V2 = { x: (hand.palm.x * this.aspect) / hs, y: hand.palm.y / hs }
    const vel: V2 = { x: (hand.kinematics.velocity.x * this.aspect) / hs, y: hand.kinematics.velocity.y / hs }
    this.lastFed = { pos, vel, t }
    const stroke = this.segmenter.update({ tMs: t, pos, vel })
    if (stroke) this.evaluate(stroke, hand, t, cfg, events)
  }

  private evaluate(s: StrokeCandidate, hand: TrackedHand, t: number, cfg: GestureConfig, events: ConductingEvent[]) {
    const b = cfg.beat
    const sens = Math.max(0.25, cfg.tracking.sensitivity)
    const { minAmp, minPeak } = this.adaptiveThresholds(s, b.minAmplitude / sens, b.minPeakSpeed / sens)
    const reject = (reason: RejectReason) => {
      if (reason === 'too-soon') this.stats.tooSoon++
      else if (reason === 'off-pattern') {
        this.stats.offPattern++
        this.breakChain()
      }
      else if (reason !== 'awaiting-downbeat') this.stats.ignored++
      // Report only movements that looked like deliberate strokes; tiny jitter would be noise.
      if (s.amplitude >= 0.5 * minAmp) {
        events.push({ type: 'stroke-rejected', timestampMs: t, reason, amplitude: s.amplitude, peakSpeed: s.peakSpeed, direction: directionName(s.vector) })
      }
    }
    if (s.amplitude < minAmp) return reject('too-small')
    if (s.peakSpeed < minPeak || s.durationMs > b.maxStrokeMs) return reject('too-slow')
    if (s.durationMs < b.minStrokeMs) return reject('too-brief')
    if (this.lastBeat && s.ictusMs - this.lastBeat.tMs < b.minBeatIntervalMs) return reject('too-soon')

    const decision = this.pattern.decide(s.vector)
    if (!decision.accepted) return reject(decision.reason)

    // Interval and timing plausibility (against the tempo so far).
    const prevT = this.lastBeat && this.rightLastSeenGapOk(s.ictusMs) ? this.lastBeat.tMs : null
    const intervalMs = prevT === null ? null : (s.ictusMs - prevT) / (1 + decision.skipped)
    const expected = this.tempo.intervalMs
    let timing = 1
    if (intervalMs !== null && expected !== null && expected > 0) {
      const r = intervalMs / expected
      timing = r >= 0.75 && r <= 1.33 ? 1 : r >= 0.5 && r <= 2 ? 0.6 : 0.25
    }
    const parts = [
      clamp01(s.amplitude / (1.8 * minAmp)),
      clamp01(s.peakSpeed / (1.8 * minPeak)),
      clamp01((decision.cos - 0.2) / 0.7),
      clamp01(hand.confidence),
      timing,
    ]
    const confidence = Math.pow(parts.reduce((a, x) => a * Math.max(x, 0.02), 1), 1 / parts.length)
    const usedForTempo = confidence >= b.minConfidence

    this.beatCount++
    const beatInBar = decision.beatIndex + 1
    if (beatInBar === 1) this.bar++
    this.stats.beatsAccepted++
    this.stats.skippedBeats += decision.skipped
    if (decision.resynced) this.stats.resyncs++
    this.lastBeat = { tMs: s.ictusMs, detectedMs: t, beatInBar, confidence }

    const beat: BeatEvent = {
      type: 'beat', index: this.beatCount, beatInBar, bar: Math.max(1, this.bar), timestampMs: s.ictusMs, detectedAtMs: t,
      direction: directionName(s.vector), intervalMs, skipped: decision.skipped, resynced: decision.resynced, confidence, usedForTempo,
    }
    events.push(beat)

    this.chain++
    this.chainBeats.push({ tMs: s.ictusMs, skipped: decision.skipped })
    if (this.chainBeats.length > 5) this.chainBeats.shift()
    if (!usedForTempo) {
      // Keep the chain intact so the next good beat measures from this one, but don't learn from it.
      this.tempo.breakChain()
      this.pendingTempo = []
    } else if (this.chain >= b.minChainForTempo) {
      if (!this.regular(b.maxIntervalRatio)) {
        // In-order beats, but too uneven to trust as a tempo (typical of random waving): don't learn from this stretch.
        this.tempo.breakChain()
        this.pendingTempo = []
        return
      }
      // Chain established: feed everything gathered since it began, then follow beat by beat.
      let res: ReturnType<TempoEstimator['addBeat']> = null
      for (const p of [...this.pendingTempo, { tMs: s.ictusMs, skipped: decision.skipped }]) res = this.tempo.addBeat(p) ?? res
      this.pendingTempo = []
      if (res) events.push({ type: 'tempo', timestampMs: t, bpm: res.state.bpm, rawBpm: res.state.rawBpm, stability: res.state.stability ?? 0 })
    } else {
      this.pendingTempo.push({ tMs: s.ictusMs, skipped: decision.skipped })
    }
  }

  /**
   * Small-gesture adaptation. The default thresholds suit a comfortable, orchestra-sized stroke; people with a small
   * gesture (or a cramped space) would have most beats rejected as "too small". When the last few strokes are REGULAR —
   * similar in size and evenly spaced in time, which random waving and tremor are not — the amplitude and speed
   * thresholds relax to just below those strokes. A hard floor (30 % of the default) means that tremor, drifting
   * and fidgeting can never qualify, and strokes that are larger than the default are unaffected.
   */
  private adaptiveThresholds(s: StrokeCandidate, minAmp: number, minPeak: number): { minAmp: number; minPeak: number } {
    const r = this.recentStrokes
    r.push({ amplitude: s.amplitude, peakSpeed: s.peakSpeed, ictusMs: s.ictusMs })
    if (r.length > 6) r.shift()
    const last = r.slice(-4)
    if (last.length < 4) return { minAmp, minPeak }
    const floor = 0.3 * minAmp
    const amps = last.map((x) => x.amplitude)
    const lo = Math.min(...amps)
    const hi = Math.max(...amps)
    if (lo < floor || hi / lo > 2.2) return { minAmp, minPeak }
    const gaps = last.slice(1).map((x, i) => x.ictusMs - last[i].ictusMs)
    const mean = gaps.reduce((a, g) => a + g, 0) / gaps.length
    const cv = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) / mean
    if (mean < this.deps.getConfig().beat.minBeatIntervalMs || mean > 2000 || cv > 0.35) return { minAmp, minPeak }
    const relaxedAmp = Math.max(floor, Math.min(minAmp, 0.8 * lo))
    const ratio = Math.max(0.35, Math.min(1, relaxedAmp / minAmp))
    return { minAmp: relaxedAmp, minPeak: minPeak * ratio }
  }

  /**
   * The last two beat intervals of the chain agree to within `maxRatio`; or, because real strokes alternate between long and short, the last
   * two pairs of beats do (more strictly). Random waving seldom manages either.
   */
  private regular(maxRatio: number): boolean {
    const c = this.chainBeats
    if (c.length < 3) return true
    const iv = (i: number) => (c[i].tMs - c[i - 1].tMs) / (1 + c[i].skipped)
    const a = iv(c.length - 2)
    const bb = iv(c.length - 1)
    const r = Math.max(a, bb) / Math.max(1, Math.min(a, bb))
    if (r <= maxRatio) return true
    if (this.chain < 6 || c.length < 5 || r > 1.9) return false
    const now = a + bb
    const before = iv(c.length - 3) + iv(c.length - 4)
    return Math.max(now, before) / Math.min(now, before) <= PAIR_RATIO
  }

  private breakChain() {
    this.chain = 0
    this.pendingTempo = []
    this.chainBeats = []
    this.tempo.breakChain()
  }

  /** The interval to the last beat is only meaningful if tracking was continuous enough in between. */
  private rightLastSeenGapOk(ictusMs: number): boolean {
    const limit = Math.max(this.deps.getConfig().beat.patternResetGapMs, 2.5 * (this.tempo.intervalMs ?? 0))
    return this.lastBeat !== null && ictusMs - this.lastBeat.tMs <= limit
  }

  // ───────────── conducting state ─────────────

  private updateState(t: number, frame: HandFrame, events: ConductingEvent[]) {
    const rightOk = frame.right?.status === 'tracking' || this.batonActive || this.loneHand(frame, this.deps.getConfig()) !== null
    const interval = this.tempo.intervalMs ?? 800
    const recent = this.lastBeat !== null && t - this.lastBeat.detectedMs <= Math.max(1500, 2.2 * interval)
    let next: ConductingState
    if (!rightOk) next = recent || this.state === 'conducting' || this.state === 'stalled' ? 'tracking-lost' : 'no-hand'
    else if (recent && this.pattern.expectedBeat !== null) next = this.chain >= 2 ? 'conducting' : 'waiting'
    else if (this.lastBeat && this.pattern.expectedBeat !== null) next = 'stalled'
    else next = 'waiting'
    if (!rightOk && this.state === 'tracking-lost' && !recent && t - (this.rightLastSeenMs ?? t) > Math.max(this.deps.getConfig().beat.patternResetGapMs, 2.5 * interval)) next = 'no-hand'
    if (next !== this.state) {
      events.push({ type: 'state', timestampMs: t, state: next, previous: this.state })
      this.state = next
    }
  }

  private segParams(cfg: GestureConfig) {
    const sens = Math.max(0.25, cfg.tracking.sensitivity)
    return { startSpeed: cfg.beat.strokeStartSpeed / sens, endRatio: cfg.beat.strokeEndRatio, turnAngleDeg: cfg.beat.turnAngleDeg, maxStrokeMs: cfg.beat.maxStrokeMs }
  }
  private patternParams(cfg: GestureConfig) {
    return { tolerance: cfg.beat.directionTolerance, downbeatResyncCos: cfg.beat.downbeatResyncCos, allowSkip: cfg.beat.allowSkip, skipCos: cfg.beat.skipCos }
  }
}
