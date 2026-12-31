import type { V2 } from './directions'
import { angleBetweenDeg, dot, norm, sub, unit } from './directions'

/**
 * Splits the right palm's trajectory into STROKES and finds the ictus (the point where a stroke ends and the beat is
 * felt). It looks at velocity and direction over time, never at absolute screen position:
 *  - a stroke starts when speed rises above `startSpeed`;
 *  - it ends at a CORNER (direction changes by more than `turnAngleDeg` while still moving — continuous patterns) or
 *    when speed falls below `endRatio` × the stroke's peak speed (a stop/bounce);
 *  - the ictus is the point of greatest progress along the stroke direction, not the moment of detection; its time is found between the
 *    pictures (see `arrivalMs`).
 * Units: distances in hand sizes, speeds in hand sizes per second, times in ms.
 */
export interface SegmenterSample {
  tMs: number
  pos: V2
  vel: V2
}

export interface SegmenterParams {
  startSpeed: number
  endRatio: number
  turnAngleDeg: number
  maxStrokeMs: number
}

export interface StrokeCandidate {
  startMs: number
  ictusMs: number
  detectedMs: number
  /** Unit vector of the net movement start → ictus. */
  vector: V2
  /** Length of that movement, hand sizes. */
  amplitude: number
  peakSpeed: number
  durationMs: number
  endedBy: 'corner' | 'stop' | 'timeout'
}

interface Active {
  /** True once the stroke has moved far enough for `dir` to be fixed to its initial heading. */
  locked: boolean
  startPos: V2
  startMs: number
  dir: V2
  peak: number
  maxProj: number
  maxPos: V2
  maxMs: number
  /** First moment the heading began to diverge from `dir` (start of a corner); reset if it swings back. */
  onset: { pos: V2; ms: number } | null
  /** The slowest moment since then: where a curved stroke really arrives. */
  slow: { pos: V2; ms: number; speed: number } | null
  /** Where the hand was in each picture, so that the moment of arrival can be found between pictures. */
  trace: { t: number; pos: V2 }[]
}

const MIN_DIR_DISTANCE = 0.3 // hand sizes of travel after which the stroke's reference direction is fixed
const MIN_CORNER_DISTANCE = 0.4
/** A turn taken slower than this part of the stroke's top speed has a point of arrival; a faster one is a flowing corner. */
const ARRIVAL_RATIO = 0.55
/** Two pictures further apart than this do not belong to one movement (ms). */
const NEAR_MS = 250
/**
 * From three quarters of the way to the end takes this part of the time from one quarter to three quarters: 0.94 for a hand that comes to rest,
 * 0.64 for one that rebounds. What is the same in every stroke cancels in the beats.
 */
const LAST_QUARTER = 0.75

export class StrokeSegmenter {
  private s: Active | null = null
  /** After a stroke ends, speed must dip below the start threshold before another can begin (ignores the deceleration tail). */
  private armed = true
  private valley = Infinity
  private before: SegmenterSample | null = null

  constructor(private p: SegmenterParams) {}

  setParams(p: SegmenterParams) {
    this.p = p
  }

  get active(): boolean {
    return this.s !== null
  }

  abort() {
    this.s = null
    this.armed = true
    this.before = null
  }

  update(sample: SegmenterSample): StrokeCandidate | null {
    const before = this.before && sample.tMs - this.before.tMs <= NEAR_MS ? this.before : null
    this.before = sample
    const speed = norm(sample.vel)
    if (!this.s) {
      if (!this.armed) {
        // A new stroke is a dip followed by re-acceleration; a monotonically falling speed is just the previous stroke's tail.
        this.valley = Math.min(this.valley, speed)
        if (speed < this.p.startSpeed || speed > this.valley * 1.3 + 0.2) this.armed = true
      }
      if (!this.armed || speed < this.p.startSpeed) return null
      // The way up to this picture belongs to the stroke: with 7 pictures a second it can be a third of it.
      const from = before ?? sample
      this.begin(from.pos, from.tMs, unit(sample.vel), speed)
    }
    const st = this.s!
    st.peak = Math.max(st.peak, speed)
    const disp = sub(sample.pos, st.startPos)
    const dist = norm(disp)
    // The reference heading is fixed early (not continuously updated from net displacement), otherwise the chord would
    // rotate together with a corner and hide it.
    if (!st.locked && dist >= MIN_DIR_DISTANCE) {
      st.dir = unit(disp)
      st.locked = true
    }
    const proj = dot(disp, st.dir)
    if (st.trace.length < 400) st.trace.push({ t: sample.tMs, pos: sample.pos })
    if (proj > st.maxProj) {
      st.maxProj = proj
      st.maxPos = sample.pos
      st.maxMs = sample.tMs
    }

    if (st.locked && speed >= 0.6 * this.p.startSpeed) {
      const ang = angleBetweenDeg(sample.vel, st.dir)
      if (ang > this.p.turnAngleDeg * 0.5) st.onset ??= { pos: sample.pos, ms: sample.tMs }
      else if (ang < this.p.turnAngleDeg * 0.3) st.onset = st.slow = null
    }
    if (st.onset && (!st.slow || speed < st.slow.speed)) st.slow = { pos: sample.pos, ms: sample.tMs, speed }
    // Corner: still moving quickly but heading somewhere clearly different → the previous stroke ended at its extreme point.
    if (speed >= 0.6 * this.p.startSpeed && dist >= MIN_CORNER_DISTANCE && angleBetweenDeg(sample.vel, st.dir) > this.p.turnAngleDeg) {
      // The ictus of a corner is where the turn BEGAN (progress along the old heading stops being meaningful once the
      // new heading is nearly perpendicular, as in the 3/4 pattern). A hand that turns straight back has been further before.
      if (st.onset && st.maxMs >= st.onset.ms) {
        // …unless the hand slowed down in it: a slow, curved stroke starts to bend long before it arrives, and the beat is the arrival.
        const at = st.slow && st.slow.speed < ARRIVAL_RATIO * st.peak ? st.slow : st.onset
        st.maxPos = at.pos
        st.maxMs = at.ms
      }
      const done = this.finish(sample.tMs, 'corner')
      this.begin(done.ictusPos, done.candidate.ictusMs, unit(sample.vel), speed, sample)
      return done.candidate
    }
    // Stop / bounce: speed has collapsed relative to this stroke's peak.
    if (speed < this.p.endRatio * st.peak) {
      const done = this.finish(sample.tMs, 'stop')
      this.armed = speed < this.p.startSpeed
      this.valley = speed
      return done.candidate
    }
    // Too long to be one stroke.
    if (sample.tMs - st.startMs > this.p.maxStrokeMs) {
      const done = this.finish(sample.tMs, 'timeout')
      if (speed >= this.p.startSpeed) this.begin(sample.pos, sample.tMs, unit(sample.vel), speed)
      else {
        this.armed = true
      }
      return done.candidate
    }
    return null
  }

  private begin(pos: V2, tMs: number, dir: V2, speed: number, seen?: SegmenterSample) {
    const trace = seen ? [{ t: seen.tMs, pos: seen.pos }] : []
    this.s = { locked: false, startPos: pos, startMs: tMs, dir, peak: speed, maxProj: 0, maxPos: pos, maxMs: tMs, onset: null, slow: null, trace }
  }

  /**
   * The moment of arrival, to a fraction of a picture. The pictures alone put every beat on a grid of 33–150 ms, which made a steady hand look
   * unsteady on a slow computer. A hand is timed best where it is fastest: from the moments it had a quarter and three quarters of
   * its way behind it follows when it got there. That only decides WHEN between the pictures before and after the arrival it was, so
   * an odd stroke cannot send the beat anywhere else.
   */
  private arrivalMs(st: Active): number {
    const i = st.trace.findIndex((x) => x.t >= st.maxMs)
    const way = sub(st.maxPos, st.startPos)
    const len2 = dot(way, way)
    if (i < 0 || len2 < 1e-9) return st.maxMs
    const passed = (part: number): number | null => {
      let a = { t: st.startMs, p: 0 }
      for (const s of st.trace) {
        if (s.t <= a.t) continue
        const b = { t: s.t, p: dot(sub(s.pos, st.startPos), way) / len2 }
        if (b.p >= part) return a.t + ((part - a.p) / (b.p - a.p)) * (b.t - a.t)
        a = b
      }
      return null
    }
    const quarter = passed(0.25)
    const threeQuarters = passed(0.75)
    if (quarter === null || threeQuarters === null) return st.maxMs
    const from = i > 0 ? st.trace[i - 1].t : st.startMs
    const to = (st.trace[i + 1] ?? st.trace[i]).t
    return Math.max(from, Math.min(to, threeQuarters + LAST_QUARTER * (threeQuarters - quarter)))
  }

  private finish(detectedMs: number, endedBy: StrokeCandidate['endedBy']) {
    const st = this.s!
    st.maxMs = this.arrivalMs(st)
    this.s = null
    const d = sub(st.maxPos, st.startPos)
    return {
      ictusPos: st.maxPos,
      candidate: {
        startMs: st.startMs,
        ictusMs: st.maxMs,
        detectedMs,
        vector: unit(d),
        amplitude: norm(d),
        peakSpeed: st.peak,
        durationMs: st.maxMs - st.startMs,
        endedBy,
      } satisfies StrokeCandidate,
    }
  }
}
