import type { HandFrame } from '@/vision/types'
import type { ConductingEvent, GestureSnapshot } from '@/gesture/types'

/**
 * A rolling trace of the last ~30 seconds of tracking, for tuning the gesture settings against real hands: palm positions,
 * the engine's state and tempo, and the beats/rejections it decided. NO image data ever goes in. The trace stays in memory and
 * leaves the page only when the user presses "Save trace", as a file they can read and send (or not).
 */
export interface TraceFrame {
  t: number
  /** Palm centres in display space, null = not tracked. */
  r: [number, number, number] | null // x, y, confidence
  l: [number, number, number] | null
  state: string
  bpm: number | null
  events?: { type: string; [k: string]: unknown }[]
}

export interface TraceFile {
  app: 'maestro'
  kind: 'tracking-trace'
  version: 1
  savedAt: string
  note: string
  seconds: number
  source: string
  settings: unknown
  frames: TraceFrame[]
}

const r3 = (n: number) => Math.round(n * 1000) / 1000

export class TraceRecorder {
  private frames: TraceFrame[] = []
  constructor(private windowMs = 30_000) {}

  add(frame: HandFrame, snapshot: GestureSnapshot, events: readonly ConductingEvent[]): void {
    const hand = (h: HandFrame['right']): TraceFrame['r'] => (h ? [r3(h.palm.x), r3(h.palm.y), r3(h.confidence)] : null)
    const f: TraceFrame = { t: Math.round(frame.timestampMs), r: hand(frame.right), l: hand(frame.left), state: snapshot.state, bpm: snapshot.bpm === null ? null : Math.round(snapshot.bpm * 10) / 10 }
    const interesting = events.filter((e) => e.type === 'beat' || e.type === 'stroke-rejected')
    if (interesting.length) {
      f.events = interesting.map((e) => {
        if (e.type === 'beat') return { type: 'beat', beatInBar: e.beatInBar, confidence: r3(e.confidence), intervalMs: e.intervalMs === null ? null : Math.round(e.intervalMs), skipped: e.skipped, usedForTempo: e.usedForTempo }
        return { type: 'stroke-rejected', reason: (e as { reason: string }).reason }
      })
    }
    this.frames.push(f)
    const cutoff = f.t - this.windowMs
    let drop = 0
    while (drop < this.frames.length && this.frames[drop].t < cutoff) drop++
    if (drop) this.frames.splice(0, drop)
  }

  get size() {
    return this.frames.length
  }
  clear() {
    this.frames = []
  }

  toFile(source: string, settings: unknown, now = new Date()): TraceFile {
    const first = this.frames[0]?.t ?? 0
    const last = this.frames[this.frames.length - 1]?.t ?? 0
    return {
      app: 'maestro', kind: 'tracking-trace', version: 1, savedAt: now.toISOString(),
      note: 'Palm positions and gesture decisions only. No video, no images, no landmarks beyond the palm centre.',
      seconds: Math.round((last - first) / 100) / 10, source, settings, frames: this.frames.map((f) => ({ ...f })),
    }
  }
}
