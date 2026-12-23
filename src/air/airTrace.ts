import type { HandFrame, TrackedHand } from '@/vision/types'
import { openness } from './airField'

type Hand = [x: number, y: number, confidence: number, openness: number | null]
interface Row { t: number; r: Hand | null; l: Hand | null; lane: number | null; lane2: number | null; hits: number }
const r3 = (n: number) => Math.round(n * 1000) / 1000

/** The last 30 seconds on the Air page: where the palms were, how open the hands, and what sounded. Never a picture; it leaves only as a file the player saves. */
export class AirTrace {
  private rows: Row[] = []
  constructor(private windowMs = 30_000) {}
  add(f: HandFrame, aspect: number, now: { lane: number | null; lane2: number | null; hit: { n: number } | null }) {
    const open = (h: TrackedHand) => {
      const o = openness(h.landmarks, aspect)
      return o === null ? null : r3(o)
    }
    const hand = (h: TrackedHand | null): Hand | null => (h ? [r3(h.palm.x), r3(h.palm.y), r3(h.confidence), open(h)] : null)
    this.rows.push({ t: Math.round(f.timestampMs), r: hand(f.right), l: hand(f.left), lane: now.lane, lane2: now.lane2, hits: now.hit?.n ?? 0 })
    while (this.rows[0].t < f.timestampMs - this.windowMs) this.rows.shift()
  }
  toFile(settings: unknown, now = new Date()) {
    if (!this.rows.length) return null
    const seconds = Math.round((this.rows[this.rows.length - 1].t - this.rows[0].t) / 100) / 10
    return { app: 'maestro', kind: 'air-trace', version: 1, savedAt: now.toISOString(), note: 'Palm positions, how open each hand was, and the notes that sounded. No video and no images.', seconds, settings, frames: [...this.rows] }
  }
}
