import type { Score, TempoMark } from './score'

/** Beats (quarter notes) on either side that count as "this passage". */
const AROUND = 8
/** A tempo that stays put for this many beats is a passage of its own, whatever surrounds it (twice as many in the ending). */
const HELD = 4
/** The last beats of a piece belong to the passage before them: that is where composers write the final slowing-down. */
const ENDING = 16
/** How far the composer may lean on a conductor's tempo. */
const SLOWEST_BEND = 0.65
const QUICKEST_BEND = 1.35

export interface TempoPlace {
  beat: number
  /** Quarter notes a minute, as printed in the score. */
  written: number
  /** The tempo of the passage this place belongs to. */
  level: number
  /** `written` against `level`, within reason: what is left of the composer's tempo when a conductor sets the speed. */
  bend: number
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]
const steady = (a: number, b: number) => Math.abs(a / b - 1) <= 0.02

/** Average tempo of every whole beat. */
function perBeat(marks: readonly TempoMark[], beats: number): number[] {
  const out: number[] = []
  let i = 0
  for (let b = 0; b < beats; b++) {
    let minutes = 0
    let at = b
    while (at < b + 1) {
      while (i + 1 < marks.length && marks[i + 1].beat <= at) i++
      const to = Math.min(b + 1, marks[i + 1]?.beat ?? Infinity)
      minutes += (to - at) / marks[i].bpm
      at = to
    }
    out.push(1 / minutes)
  }
  return out
}

/**
 * The score's tempo marks, taken apart. A piece may begin slowly and go on fast, carry a silent bar at 120 before the real tempo, or have
 * a mark on every beat (a performance somebody played). While nobody conducts all of that is played as printed. Once somebody does,
 * their beat IS the tempo: only the small bends inside a passage (a ritardando, a breath) are left on top of it. Measuring everything
 * against the first mark instead made the fast part of such a piece run at more than twice the speed of the hand.
 */
export function tempoPlan(score: Pick<Score, 'tempoMap' | 'totalBeats' | 'referenceBpm'>): TempoPlace[] {
  // one mark per place (the last one counts), beginning at 0
  const marks: TempoMark[] = []
  for (const m of score.tempoMap) {
    if (marks.length && m.beat <= marks[marks.length - 1].beat) marks[marks.length - 1] = { ...m, beat: marks[marks.length - 1].beat }
    else marks.push(marks.length ? m : { ...m, beat: 0 })
  }
  if (!marks.length) marks.push({ beat: 0, bpm: score.referenceBpm })

  const end = Math.max(1, Math.ceil(score.totalBeats))
  const tempo = perBeat(marks, end)
  const endingAt = end - ENDING
  const body = endingAt > 0 ? tempo.slice(0, endingAt) : tempo
  const around = (beat: number) => {
    const k = Math.min(body.length - 1, Math.max(0, Math.floor(beat)))
    return median(body.slice(Math.max(0, k - AROUND), k + AROUND + 1))
  }
  const beforeEnding = around(endingAt - 1)

  const out: TempoPlace[] = []
  for (let i = 0; i < marks.length; ) {
    const from = marks[i]
    let j = i + 1
    while (j < marks.length && steady(marks[j].bpm, from.bpm)) j++
    const length = (marks[j]?.beat ?? end) - from.beat
    const ending = from.beat >= endingAt
    const held = length >= (ending ? 2 * HELD : HELD)
    for (; i < j; i++) {
      const { beat, bpm: written } = marks[i]
      const level = held ? from.bpm : ending ? beforeEnding : around(beat)
      out.push({ beat, written, level, bend: Math.max(SLOWEST_BEND, Math.min(QUICKEST_BEND, written / level)) })
    }
  }
  return out
}

/** The place a beat falls in. */
export function tempoAt(plan: readonly TempoPlace[], beat: number): TempoPlace {
  let lo = 0
  let hi = plan.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (plan[mid].beat <= beat) lo = mid
    else hi = mid - 1
  }
  return plan[lo]
}
