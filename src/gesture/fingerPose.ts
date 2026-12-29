import type { MixerGestureConfig } from '@/config/gestureConfig'
import type { Landmark } from '@/vision/types'

/**
 * Reads how many fingers a hand is holding up, from the 21 landmarks alone (no model, no training).
 * A finger is EXTENDED when its tip is clearly farther from the wrist than its knuckle (MCP) and than its middle joint
 * (PIP); curled fingers fold the tip back towards the palm. The thumb is not counted as a finger: it must be TUCKED
 * across the palm for the pose to count at all, which is what separates the deliberate "number" pose from a relaxed open
 * hand (where the thumb sticks out) during ordinary dynamics conducting.
 */
export interface FingerPose {
  /** Extended state of index, middle, ring, pinky. */
  extended: [boolean, boolean, boolean, boolean]
  /** How many of the four are extended, 0–4. */
  count: number
  thumbTucked: boolean
}

const FINGERS: readonly (readonly [number, number, number])[] = [
  [5, 6, 8], // index: MCP, PIP, tip
  [9, 10, 12],
  [13, 14, 16],
  [17, 18, 20],
]

/** Real hands: 0.18 … 0.54 with the thumb laid across the palm, −0.16 … −0.94 for open hands. */
const THUMB_ACROSS_MIN = 0.03

/** Where the thumb's tip lies along the knuckles: 0 = at the index knuckle, 1 = at the little finger's, negative = outside the palm. */
export function thumbAcross(lm: readonly Landmark[], aspect: number): number {
  const kx = (lm[17].x - lm[5].x) * aspect
  const ky = lm[17].y - lm[5].y
  return ((lm[4].x - lm[5].x) * aspect * kx + (lm[4].y - lm[5].y) * ky) / Math.max(1e-9, kx * kx + ky * ky)
}

export function readFingerPose(lm: readonly Landmark[], aspect: number, cfg: Pick<MixerGestureConfig, 'extendedRatio' | 'thumbTuckedMax'>): FingerPose | null {
  if (lm.length < 21) return null
  const d = (a: number, b: number) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y)
  const size = d(0, 9) // wrist → middle knuckle: the hand's own scale
  if (size < 1e-4) return null
  const extended = FINGERS.map(([mcp, pip, tip]) => {
    const tipD = d(tip, 0)
    return tipD > d(pip, 0) && tipD / Math.max(1e-6, d(mcp, 0)) >= cfg.extendedRatio
  }) as FingerPose['extended']
  const count = extended.filter(Boolean).length
  // A relaxed open hand can bring the thumb as near as 0.4 (measured on photographs), so distance alone cannot tell it from a four.
  // What can: in the deliberate pose the thumb's tip lies OVER the palm, past the index knuckle; in the open hand it stays outside.
  const acrossPalm = count < 3 || thumbAcross(lm, aspect) >= THUMB_ACROSS_MIN
  return { extended, count, thumbTucked: d(4, 9) / size <= cfg.thumbTuckedMax && acrossPalm }
}
