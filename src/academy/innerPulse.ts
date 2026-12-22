/** Eight clicks are heard, then the clicks stop and the listener carries on alone for sixteen beats. */
export const HEARD = 8
export const ALONE = 16

export interface PulseResult {
  /** Tempo of the taps made in silence (least-squares line through all of them). */
  bpm: number
  /** Percent faster (+) or slower (−) than the clicks. */
  driftPct: number
  /** How far each tap had wandered from the clicks' tempo, in beats: + early (ahead), − late. The first tap is the reference. */
  ahead: number[]
}

/**
 * Judge only the drift. Everything is measured from the first silent tap, so the delay of the speakers, the keyboard and the person's
 * reaction (all constant) cancel out. A missed beat is counted as missed, not as slowing down.
 */
export function evaluatePulse(tapsMs: readonly number[], targetBpm: number): PulseResult | null {
  if (tapsMs.length < 8) return null
  const beat = 60000 / targetBpm
  const k = [0]
  for (let i = 1; i < tapsMs.length; i++) k.push(k[i - 1] + Math.max(1, Math.round((tapsMs[i] - tapsMs[i - 1]) / beat)))
  const n = k.length
  const mk = k.reduce((a, b) => a + b, 0) / n
  const mt = tapsMs.reduce((a, b) => a + b, 0) / n
  let num = 0
  let den = 0
  for (let i = 0; i < n; i++) {
    num += (k[i] - mk) * (tapsMs[i] - mt)
    den += (k[i] - mk) ** 2
  }
  const interval = num / den
  if (!(interval > 0)) return null
  const bpm = 60000 / interval
  return { bpm, driftPct: (bpm / targetBpm - 1) * 100, ahead: tapsMs.map((t, i) => k[i] - (t - tapsMs[0]) / beat) }
}

export function pulseVerdict(r: PulseResult): string {
  const d = Math.abs(r.driftPct)
  const way = r.driftPct > 0 ? 'sped up' : 'slowed down'
  if (d < 1) return 'You held the tempo almost exactly.'
  if (d < 3) return `You ${way} by ${d.toFixed(1)}%. Few listeners would notice.`
  if (d < 7) return `You ${way} by ${d.toFixed(1)}%. Most people drift about here: try breathing with the beat.`
  return `You ${way} by ${d.toFixed(0)}%. Count the half-beats in your head (one-and-two-and) and try again.`
}
