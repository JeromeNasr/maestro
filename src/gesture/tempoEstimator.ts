import type { TempoConfig } from '@/config/gestureConfig'

export interface TempoState {
  /** Smoothed BPM to drive the music. */
  bpm: number
  /** Median of recent intervals, unsmoothed. */
  rawBpm: number
  /** 0–1; null until there are at least 3 intervals. */
  stability: number | null
  /** Median interval, ms. */
  intervalMs: number
  intervalCount: number
}

export interface BeatInput {
  /** Ictus time, ms. */
  tMs: number
  /** Beats inferred as missed just before this one (the interval is divided accordingly). */
  skipped: number
}

interface Point {
  /** Beats since the chain began (missed ones count). */
  idx: number
  t: number
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * BPM from successive beat intervals, built to avoid unstable jumps:
 *  1. intervals outside [60000/maxBpm, 60000/minBpm] are ignored;
 *  2. a gap much longer than the current beat restarts the interval chain (nothing learned across a tracking loss);
 *  3. an interval far from the recent median is an outlier and ignored — unless several in a row agree, which is a
 *     genuine tempo change and is accepted;
 *  4. the tempo is the slope of a line through the last beats, in which every beat of the bar may have its own lean; the first one is taken as it is,
 *     later ones through an exponential smoother whose per-beat change is capped.
 */
export class TempoEstimator {
  private intervals: number[] = []
  private lastT: number | null = null
  private bpm: number | null = null
  private raw: number | null = null
  private pendingOutliers: number[] = []
  /** The first tempo has been read from enough beats; from then on it moves smoothly. */
  private settled = false
  /** Ictus times of the current chain against their beat index (missed beats count), for the regression estimate. */
  private points: Point[] = []

  constructor(private cfg: TempoConfig, private beatsPerBar = 4) {}

  /**
   * Beats of the pattern in use. A hand does not reach every beat of the pattern equally early (the strokes differ in length and
   * direction), so the intervals inside a bar are uneven in the same way in every bar. From a beat to the SAME beat one bar later that
   * unevenness cancels.
   */
  setBeatsPerBar(n: number) {
    this.beatsPerBar = n
  }

  setConfig(cfg: TempoConfig) {
    this.cfg = cfg
  }

  /** Expected interval (ms) of the next beat, or null if unknown. */
  get intervalMs(): number | null {
    return this.intervals.length ? median(this.intervals) : null
  }
  get state(): TempoState | null {
    if (this.bpm === null || this.raw === null) return null
    return { bpm: this.bpm, rawBpm: this.raw, stability: this.stability(), intervalMs: median(this.intervals), intervalCount: this.intervals.length }
  }

  /** Forget the chain (tracking loss) but keep the last tempo so the music can carry on. */
  breakChain() {
    this.lastT = null
    this.pendingOutliers = []
    this.points = []
  }

  reset() {
    this.intervals = []
    this.lastT = null
    this.bpm = null
    this.raw = null
    this.settled = false
    this.pendingOutliers = []
    this.points = []
  }

  /** Returns the new tempo state if this beat changed it, null otherwise. */
  addBeat(b: BeatInput): { state: TempoState; interval: number | null } | null {
    const prev = this.lastT
    this.lastT = b.tMs
    if (prev === null) {
      this.points = [{ idx: 0, t: b.tMs }]
      return null
    }
    const lastIdx = this.points.at(-1)?.idx ?? 0
    const newPoint = { idx: lastIdx + 1 + b.skipped, t: b.tMs }
    const interval = (b.tMs - prev) / (1 + b.skipped)
    const lo = 60000 / this.cfg.maxBpm
    const hi = 60000 / this.cfg.minBpm
    if (interval < lo || interval > hi) {
      this.points = [{ idx: 0, t: b.tMs }]
      return null
    }
    this.points.push(newPoint)
    if (this.points.length > 10) this.points.shift()

    const bar = this.barInterval()
    if (bar !== null && this.barMoved(bar)) {
      // Nearly every beat of the last bar was faster (or slower) than the tempo held: that is a new tempo, however uneven the beats.
      this.points = this.points.slice(-(this.beatsPerBar + 1))
      this.intervals = this.lastIntervals().slice(-this.cfg.medianWindow)
      this.pendingOutliers = []
    } else if (this.intervals.length >= 3) {
      const med = median(this.intervals)
      const uneven = bar !== null && this.raw !== null && Math.abs((bar * this.raw) / 60000 - 1) < 0.1 // odd on its own, but the bar as a whole is in time
      if (!uneven && Math.abs(interval - med) / med > this.cfg.outlierFraction) {
        // One odd interval is ignored (a slip, a hesitation, a missed beat). A few in a row that AGREE are a real tempo
        // change — including a very large slowdown. (This used to discard anything over 2.2× the current beat as "a
        // pause", for ever: after a big ritardando every beat looked like a pause and the tempo never came back down.)
        this.pendingOutliers.push(interval)
        if (this.pendingOutliers.length > 4) this.pendingOutliers.shift()
        // A beat more than twice as long as the current one: two such beats in a row are enough (this is the case that
        // used to be thrown away); everything else needs three that agree.
        const big = interval > 2 * med
        const need = big ? 2 : 3
        const tail = this.pendingOutliers.slice(-need)
        const m = median(tail)
        const agree = tail.length >= need && tail.every((x) => Math.abs(x - m) / m < (big ? 0.25 : 0.2))
        if (!agree) return null
        this.pendingOutliers = tail
        // a real tempo change: adopt the new intervals (and forget the beats of the old tempo)
        this.intervals = [...this.pendingOutliers]
        this.points = this.points.slice(-(this.pendingOutliers.length + 1))
        this.pendingOutliers = []
      } else {
        this.pendingOutliers = []
        this.push(interval)
      }
    } else {
      this.push(interval)
    }

    // Three beats make a line. One interval says too little: at the start it would send the music off at a wrong speed, and after a hiccup the
    // tempo held is the better guess.
    const fitted = this.fitIntervalMs()
    if (fitted === null) return null
    // With less than a bar to go by, a small difference is as likely to be the lean of the pattern as a new tempo.
    const small = this.settled && this.raw !== null && bar === null && Math.abs((fitted * this.raw) / 60000 - 1) < 0.1
    const rawBpm = small ? this.raw! : 60000 / fitted
    this.raw = rawBpm
    if (this.bpm === null || !this.settled) {
      this.bpm = rawBpm // the best reading of the first beats, not a walk that begins at the first interval
      this.settled = this.points.length >= 4
    } else {
      const target = this.bpm + this.cfg.smoothing * (rawBpm - this.bpm)
      const step = Math.max(-this.cfg.maxBpmStepPerBeat, Math.min(this.cfg.maxBpmStepPerBeat, target - this.bpm))
      this.bpm = Math.max(this.cfg.minBpm, Math.min(this.cfg.maxBpm, this.bpm + step))
    }
    return { state: this.state!, interval }
  }

  /**
   * Beat interval from a least-squares line through the last beats' times (time vs beat index), not from single
   * intervals. Every ictus is only known to within a camera frame (~33–90 ms); the median of single intervals then snaps
   * to whole frames and carries a steady bias (e.g. 70 BPM read as 72). A line through N beats divides that error by N.
   * Beats far off the line are dropped and the line refitted. If a short and a long fit disagree, the tempo is
   * changing: trust the short, more responsive one.
   *
   * As soon as a beat of the bar has come round again, beats are only compared with their own kind (one slope, but an offset for each beat of the
   * bar), so a pattern that leans the same way in every bar does not bend the line. For chance errors that is as exact as one line through all.
   */
  private fitIntervalMs(): number | null {
    const line = (pts: Point[]) => {
      let sxx = 0
      let sxy = 0
      const middle = new Map<Point, Point>()
      for (const kind of this.kinds(pts)) {
        const m = { idx: kind.reduce((s, p) => s + p.idx, 0) / kind.length, t: kind.reduce((s, p) => s + p.t, 0) / kind.length }
        for (const p of kind) {
          middle.set(p, m)
          sxx += (p.idx - m.idx) ** 2
          sxy += (p.idx - m.idx) * (p.t - m.t)
        }
      }
      const slope = sxx > 0 ? sxy / sxx : null
      return { slope, off: (p: Point) => Math.abs(p.t - middle.get(p)!.t - (slope ?? 0) * (p.idx - middle.get(p)!.idx)) }
    }
    const robust = (pts: Point[]): number | null => {
      if (pts.length < 3) return null
      const { slope, off } = line(pts)
      if (slope === null) return null
      const kept = pts.filter((p) => off(p) <= 0.3 * slope)
      return kept.length < pts.length && kept.length >= 3 ? line(kept).slope : slope
    }
    const long = robust(this.points.slice(-8))
    if (long === null || long <= 0) return null
    const bar = this.barInterval()
    if (bar !== null) return this.barMoved(bar) ? bar : long
    if (this.points.length >= 6) {
      const short = robust(this.points.slice(-4))
      if (short !== null && short > 0 && Math.abs(short - long) / long > 0.07) return short
    }
    return long
  }

  /** The beats by their place in the bar, or all together while none has come round again. */
  private kinds(pts: Point[]): Point[][] {
    const by = new Map<number, Point[]>()
    for (const p of pts) {
      const k = p.idx % this.beatsPerBar
      by.set(k, [...(by.get(k) ?? []), p])
    }
    return by.size < pts.length ? [...by.values()] : [pts]
  }

  /** Mean interval over exactly one bar, or null while there is no unbroken bar. */
  private barInterval(back = 0): number | null {
    const end = this.points[this.points.length - 1 - back]
    const start = end && this.points.find((p) => p.idx === end.idx - this.beatsPerBar)
    return start ? (end.t - start.t) / this.beatsPerBar : null
  }
  /** The single intervals of the last bar. */
  private lastIntervals(): number[] {
    const p = this.points.slice(-(this.beatsPerBar + 1))
    return p.slice(1).map((x, i) => (x.t - p[i].t) / (x.idx - p[i].idx))
  }
  /** Has the last bar left the tempo held so far? One stumble can lengthen a bar, so most of its beats must have moved the same way. */
  private barMoved(bar: number): boolean {
    if (this.raw === null) return false
    const held = 60000 / this.raw
    const way = Math.sign(bar - held)
    if (Math.abs(bar - held) / held < 0.08) return false
    const each = this.lastIntervals()
    return each.filter((x) => (way * (x - held)) / held > 0.03).length >= Math.max(2, Math.ceil(each.length * 0.75))
  }

  private push(interval: number) {
    this.intervals.push(interval)
    if (this.intervals.length > this.cfg.medianWindow) this.intervals.shift()
  }

  /** How even the beats are, or how even the bars: a conductor whose pattern leans the same way every time is steady. */
  private stability(): number | null {
    if (this.intervals.length < 3) return null
    const even = (xs: number[], per: number) => {
      const mean = xs.reduce((s, x) => s + x, 0) / xs.length
      const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length)
      return Math.max(0, Math.min(1, 1 - (sd * per) / mean / 0.25))
    }
    const bars = [0, 1, 2, 3].map((b) => this.barInterval(b)).filter((x) => x !== null)
    return Math.max(even(this.intervals, 1), bars.length >= 4 ? even(bars, this.beatsPerBar) : 0)
  }
}
