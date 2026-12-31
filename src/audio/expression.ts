import { barIndexAt, barsOf } from './bars'
import { mapBpmAt, type Score, type TempoMark } from './score'
import { createPersistentStore } from '@/lib/store'

/**
 * "Expressive playback". The classics are typeset scores: every note has the same loudness and the tempo is a straight line,
 * which sounds mechanical. This adds, deterministically (no randomness, so a piece sounds the same each time):
 *
 *   • a swell across each phrase (4 bars): softer at the start, fullest around the middle, easing off at the end;
 *   • a light accent on the first beat of each bar, and a softer second-strong beat in 4/4;
 *   • a slight broadening at the end of each phrase (the last bar slows by up to `rit`, then the next phrase is back on time);
 *   • the very end of the piece ritards more.
 *
 * The slowing goes into the score's own tempo map, which the conductor's tempo multiplies, so it never fights the conductor and
 * the sequencer still has no phase correction. Pitches and note positions are untouched. 'off' returns the score unchanged.
 */
export type ExpressionMode = 'off' | 'natural'
export const expressionMode = createPersistentStore<ExpressionMode>('maestro.expression.v1', 'natural', (raw) => (raw === 'off' ? 'off' : 'natural'))

export interface ExpressionOptions {
  /** Bars per phrase. */
  phraseBars: number
  /** Velocity swing across a phrase (± this, added to the written velocity). */
  swell: number
  /** Extra velocity on beat 1 of a bar. */
  accent: number
  /** Largest slowing at phrase ends (0.05 = 5 %). */
  rit: number
  /** Largest slowing in the last phrase of the piece. */
  finalRit: number
}
export const DEFAULT_EXPRESSION: ExpressionOptions = { phraseBars: 4, swell: 0.07, accent: 0.045, rit: 0.045, finalRit: 0.16 }

const clamp01 = (v: number) => Math.min(1, Math.max(0.04, v))

export function shapeExpression(score: Score, mode: ExpressionMode, o: ExpressionOptions = DEFAULT_EXPRESSION): Score {
  if (mode === 'off' || score.totalBeats <= 0) return score
  const bars = barsOf(score)
  /** Which bar a beat is in (0 = the first whole one, −1 = the upbeat) and how far into it. */
  const place = (beat: number) => {
    const i = barIndexAt(bars, beat)
    return { bar: bars[i], index: bars[i].number - 1, into: Math.max(0, beat - bars[i].start) }
  }

  const notes = score.notes.map((n) => {
    if (n.kit) return n // drum hits keep their written strength
    const { bar, index, into } = place(n.startBeat)
    const p = index < 0 ? 0 : ((index % o.phraseBars) + into / bar.length) / o.phraseBars // place in the phrase, 0…1
    const swell = o.swell * Math.sin(Math.PI * Math.min(1, p * 1.15)) - o.swell * 0.35 // soft start, fullest mid-phrase, a little under at the end
    const strong = index >= 0 && into < 0.01
    const half = index >= 0 && bar.length / bar.beat === 4 && Math.abs(into - bar.length / 2) < 0.01
    return { ...n, velocity: clamp01(n.velocity + swell + (strong ? o.accent : half ? o.accent * 0.4 : 0)) }
  })

  // tempo map: the composer's own marks, scaled by a slowing factor sampled every half beat across the last bar of each phrase
  const lastBar = place(score.totalBeats - 0.001).index
  const factorAt = (beat: number): number => {
    const { bar, index, into } = place(beat)
    if (index !== lastBar && (index < 0 || index % o.phraseBars !== o.phraseBars - 1)) return 1
    return 1 - (index === lastBar ? o.finalRit : o.rit) * Math.min(1, into / bar.length) ** 2
  }
  const step = 0.5
  const marks: TempoMark[] = []
  const breakpoints = new Set<number>(score.tempoMap.map((m) => m.beat))
  for (let b = 0; b <= score.totalBeats + 0.001; b += step) breakpoints.add(Math.round(b * 1000) / 1000)
  let last = -1
  for (const beat of [...breakpoints].sort((a, b) => a - b)) {
    const bpm = Math.round(mapBpmAt(score, beat) * factorAt(beat) * 100) / 100
    if (bpm !== last) {
      marks.push({ beat, bpm })
      last = bpm
    }
  }
  if (!marks.length || marks[0].beat !== 0) marks.unshift({ beat: 0, bpm: score.tempoMap[0]?.bpm ?? score.referenceBpm })
  return { ...score, notes, tempoMap: marks }
}
