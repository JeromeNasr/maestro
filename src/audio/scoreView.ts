import type { Score, ScoreNote } from './score'

/** What the Studio's score view needs from a score, computed once per piece. */
export interface ScoreIndex {
  notes: readonly ScoreNote[]
  /** Pitch range shown (MIDI), trimmed of the few extreme notes so the view is not dominated by one piccolo squeak. */
  lo: number
  hi: number
  maxDur: number
}

export function indexScore(score: Score): ScoreIndex {
  const pitched = score.notes.filter((n) => !n.kit).map((n) => n.midi).sort((a, b) => a - b)
  const at = (q: number) => pitched[Math.min(pitched.length - 1, Math.max(0, Math.floor(q * (pitched.length - 1))))]
  let lo = pitched.length ? at(0.01) : 48
  let hi = pitched.length ? at(0.99) : 84
  if (hi - lo < 12) {
    const mid = (hi + lo) / 2
    lo = Math.floor(mid - 6)
    hi = Math.ceil(mid + 6)
  }
  let maxDur = 0
  for (const n of score.notes) maxDur = Math.max(maxDur, n.durationBeats)
  return { notes: score.notes, lo, hi, maxDur }
}

/** Notes that overlap [from, to) in beats. `notes` is sorted by startBeat. */
export function visibleNotes(idx: ScoreIndex, from: number, to: number): ScoreNote[] {
  const { notes } = idx
  // first note that could still be sounding at `from`: start >= from - maxDur
  const minStart = from - idx.maxDur
  let a = 0
  let b = notes.length
  while (a < b) {
    const m = (a + b) >> 1
    if (notes[m].startBeat < minStart) a = m + 1
    else b = m
  }
  const out: ScoreNote[] = []
  for (let i = a; i < notes.length && notes[i].startBeat < to; i++) {
    if (notes[i].startBeat + notes[i].durationBeats > from) out.push(notes[i])
  }
  return out
}
