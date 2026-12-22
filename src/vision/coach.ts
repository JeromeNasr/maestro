import type { HandFrame } from './types'

/** Below this mean brightness (0–1) a webcam picture is too dark or noisy for the hand model to be dependable. First estimate, not tuned on real rooms. */
export const DARK = 0.2
const TOO_CLOSE = 0.3
const TOO_FAR = 0.05
const EDGE = 0.07
/** Advice is given about what has been true for about this long, not about a single frame. */
const MEMORY_MS = 2000

/**
 * Practical advice about the camera picture, from what the tracker sees: too dark, too close, too far, hands leaving the frame.
 * One sentence at a time, the most important first, or null when all is well.
 */
export class FramingCoach {
  private luma: number | null = null
  private last: number | null = null
  private none = 0
  private size: number | null = null
  private edge = { left: 0, right: 0 }

  reset() {
    this.last = this.size = this.luma = null
    this.none = 0
    this.edge = { left: 0, right: 0 }
  }
  brightness(mean: number) {
    this.luma = mean
  }
  add(f: HandFrame) {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(500, f.timestampMs - this.last))
    this.last = f.timestampMs
    const k = dt / MEMORY_MS
    const mix = (from: number, to: number) => from + (to - from) * Math.min(1, k)
    const seen = [f.left, f.right].filter((h) => h?.status === 'tracking')
    this.none = mix(this.none, seen.length ? 0 : 1)
    for (const side of ['left', 'right'] as const) {
      const p = f[side]?.status === 'tracking' ? f[side]!.palm : null
      this.edge[side] = mix(this.edge[side], p && (p.x < EDGE || p.x > 1 - EDGE || p.y < EDGE || p.y > 1 - EDGE) ? 1 : 0)
    }
    if (seen.length) {
      const size = Math.max(...seen.map((h) => h!.handSize))
      this.size = this.size === null ? size : mix(this.size, size)
    }
  }
  get advice(): string | null {
    if (this.luma !== null && this.luma < DARK) return 'The picture is dark. A light in front of you, not behind, helps a lot.'
    if (this.none > 0.6) return null // the panel already says that no hands are seen
    if (this.size !== null && this.size > TOO_CLOSE) return 'You are very close. Step back until both arms fit in the picture.'
    if (this.size !== null && this.size < TOO_FAR) return 'You are far away. Come a little closer.'
    for (const side of ['right', 'left'] as const) if (this.edge[side] > 0.45) return `Your ${side} hand keeps leaving the picture. Beat closer to the middle, or step back.`
    return null
  }
}

/** Mean brightness (0–1) of RGBA pixels. */
export function meanLuma(d: Uint8ClampedArray): number {
  let s = 0
  for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
  return d.length ? s / (d.length / 4) / 255 : 0
}
