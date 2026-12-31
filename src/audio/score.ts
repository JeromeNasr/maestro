import type { SectionId } from '@/orchestra/sections'
import type { InstrumentId } from './instruments'

/**
 * Musical score in BEATS (quarter notes), independent of tempo. Tempo only decides how fast beats pass, so changing
 * tempo can never change a note's pitch.
 */
export interface ScoreNote {
  section: SectionId
  /** MIDI note number (pitch is fixed by this alone). */
  midi: number
  startBeat: number
  durationBeats: number
  /** 0–1 (the composer's dynamic marking; the conductor's dynamics scale on top of it). */
  velocity: number
  trackId: number
  /** Drum-kit note (General MIDI channel 10): `midi` selects the drum, not a pitch. */
  kit?: boolean
  /** Which orchestral instrument plays this note (derived from the track's program/name/register). */
  instrument?: InstrumentId
}

export interface TempoMark { beat: number; bpm: number }
export interface MeterMark { beat: number; numerator: number; denominator: number }

export interface ScoreTrack {
  id: number
  name: string
  /** General MIDI program (0–127) or null. */
  program: number | null
  channel: number
  section: SectionId
  noteCount: number
  /** Instruments that play this track's notes (several when the track doubles desks, e.g. "Cellos & Basses"). */
  instruments?: InstrumentId[]
  /** Why this track was assigned to its section (documented in the Studio and LICENSES/CLAUDE docs). */
  mappedBy: 'override' | 'drum-channel' | 'program' | 'name' | 'fallback'
}

export interface Score {
  title: string
  /** Sorted by startBeat. */
  notes: ScoreNote[]
  tempoMap: TempoMark[]
  meters: MeterMark[]
  tracks: ScoreTrack[]
  /** End of the last note, in beats. */
  totalBeats: number
  /** The tempo of most of the piece, in quarter notes a minute. */
  referenceBpm: number
  /** Beats (quarter notes) per bar of the meter that is in force for most of the piece. */
  beatsPerBar: number
  /** Quarter notes before the first whole bar (0 when the music begins on the first beat of one). See bars.ts. */
  upbeat?: number
}

/** Tempo of the score at a beat, from its tempo map (the composer's own ritardandi etc.). */
export function mapBpmAt(score: Score, beat: number): number {
  let bpm = score.tempoMap[0]?.bpm ?? 120
  for (const m of score.tempoMap) {
    if (m.beat <= beat) bpm = m.bpm
    else break
  }
  return bpm
}

/** The tempo that is in force longest: half of the playing time is slower, half is faster. */
export function mainTempo(marks: readonly TempoMark[], totalBeats: number): number {
  const spans = marks.map((m, i) => ({ bpm: m.bpm, minutes: Math.max(0, Math.min(marks[i + 1]?.beat ?? totalBeats, totalBeats) - m.beat) / m.bpm })).sort((a, b) => a.bpm - b.bpm)
  const half = spans.reduce((t, s) => t + s.minutes, 0) / 2
  let sum = 0
  for (const s of spans) if ((sum += s.minutes) >= half && s.minutes > 0) return s.bpm
  return marks[0]?.bpm ?? 120
}

export function sectionsUsed(score: Score): SectionId[] {
  return [...new Set(score.notes.map((n) => n.section))]
}

/** Instruments that actually play in the score (drives which sample sets are loaded). */
export function instrumentsUsed(score: Score): InstrumentId[] {
  return [...new Set(score.notes.flatMap((n) => (n.instrument ? [n.instrument] : [])))]
}

/** Duration in seconds if played exactly as written (reference tempo, composer's tempo map). */
export function nominalDurationSec(score: Score): number {
  let sec = 0
  const marks = score.tempoMap.length ? score.tempoMap : [{ beat: 0, bpm: score.referenceBpm }]
  for (let i = 0; i < marks.length; i++) {
    const from = marks[i].beat
    const to = i + 1 < marks.length ? Math.min(marks[i + 1].beat, score.totalBeats) : score.totalBeats
    if (to > from) sec += ((to - from) * 60) / marks[i].bpm
  }
  return sec
}
