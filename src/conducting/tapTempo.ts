/**
 * Tap tempo for people who cannot or do not want to use the camera: tap a button or press T in time with the music.
 * The tempo is the least-squares line through the last taps, so one sloppy tap barely matters. A long pause starts over, and so do two
 * taps in a row at a clearly different speed: a new tempo is followed from its second beat on.
 */
export class TapTempo {
  private taps: number[] = []
  constructor(private resetAfterMs = 2500, private maxTaps = 8, private minBpm = 32, private maxBpm = 220) {}

  /** Register a tap at `tMs`. Returns the tempo once there are 3 taps (2 intervals), else null. */
  tap(tMs: number): number | null {
    const last = this.taps[this.taps.length - 1]
    if (last !== undefined && tMs - last > this.resetAfterMs) this.taps = []
    if (last !== undefined && tMs - last < 120) return this.bpm() // a double-tap bounce, not a beat
    this.taps.push(tMs)
    if (this.taps.length > this.maxTaps) this.taps.shift()
    this.forgetOldTempo()
    return this.bpm()
  }

  private forgetOldTempo() {
    const n = this.taps.length
    if (n < 4) return
    const [a, b, c] = this.taps.slice(-3)
    const before = (a - this.taps[0]) / (n - 3)
    const other = (interval: number) => Math.abs(interval / before - 1) > 0.15
    if (Math.abs((c - b) / (b - a) - 1) < 0.15 && other(b - a) && other(c - b)) this.taps = [a, b, c]
  }

  reset() {
    this.taps = []
  }

  bpm(): number | null {
    const n = this.taps.length
    if (n < 3) return null
    // slope of tap time against tap index = beat interval
    const meanI = (n - 1) / 2
    const meanT = this.taps.reduce((a, b) => a + b, 0) / n
    let num = 0
    let den = 0
    this.taps.forEach((t, i) => {
      num += (i - meanI) * (t - meanT)
      den += (i - meanI) ** 2
    })
    const interval = num / den
    if (!(interval > 0)) return null
    const bpm = 60000 / interval
    return bpm < this.minBpm || bpm > this.maxBpm ? null : Math.round(bpm * 10) / 10
  }
}
