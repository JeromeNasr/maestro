import type { SectionId } from '@/orchestra/sections'
import { instrumentForNote, instrumentForTrack } from './instruments'
import { MidiParseError, readMidiFile } from './midiFile'
import { mapTrack } from './sectionMapping'
import { barLength, findUpbeat, mainMeter } from './bars'
import { mainTempo, type MeterMark, type Score, type ScoreNote, type ScoreTrack, type TempoMark } from './score'

export { MidiParseError }

export interface ParseOptions {
  /** Section overrides by track name or index (see sectionMapping.ts). */
  overrides?: Record<string, SectionId>
  title?: string
}

const MIN_DURATION_BEATS = 1 / 16
/** Tempo marks outside these limits are damage, not music. */
const TEMPO_LIMITS = [10, 600] as const

/** Meters in order, without damaged ones and without repeats that change nothing. */
function cleanMeters(marks: MeterMark[]): MeterMark[] {
  const out: MeterMark[] = []
  for (const m of marks.filter((x) => x.numerator >= 1 && barLength(x) >= 0.25 && Number.isFinite(barLength(x))).sort((a, b) => a.beat - b.beat)) {
    const last = out[out.length - 1]
    if (last && last.beat === m.beat) out.pop()
    else if (last && last.numerator === m.numerator && last.denominator === m.denominator && Math.abs(((m.beat - last.beat) / barLength(m)) % 1) < 1e-6) continue
    out.push(m)
  }
  if (!out.length || out[0].beat > 0) out.unshift({ beat: 0, numerator: 4, denominator: 4 }) // the MIDI default
  return out
}

/**
 * Parses a Standard MIDI File into a tempo-independent Score: notes in beats, tempo map, time signatures, and each
 * track assigned to one of the four orchestra sections. Pure (no audio, no DOM).
 */
export function parseMidi(data: ArrayBuffer | Uint8Array, opts: ParseOptions = {}): Score {
  const file = readMidiFile(data instanceof Uint8Array ? data : new Uint8Array(data))
  const ppq = file.ticksPerBeat
  const tracks: ScoreTrack[] = []
  const notes: ScoreNote[] = []
  file.parts.forEach((t, id) => {
    const percussion = t.channel === 9
    const program = percussion ? null : t.program
    const trackName = t.name
    const { section, mappedBy } = mapTrack({ name: trackName, program, channel: t.channel, percussion }, id, opts.overrides)
    const sortedPitches = t.notes.map((n) => n.midi).sort((a, b) => a - b)
    const medianMidi = sortedPitches[sortedPitches.length >> 1]
    const inst = instrumentForTrack({ name: trackName, program, section, medianMidi, kit: percussion })
    const used = new Set<ScoreNote['instrument']>()
    const trackNotes: ScoreNote[] = []
    for (const n of t.notes) {
      const instrument = inst === 'register' ? instrumentForNote(section, n.midi, percussion) : inst
      used.add(instrument)
      trackNotes.push({
        instrument,
        section,
        midi: n.midi,
        startBeat: n.ticks / ppq,
        durationBeats: Math.max(MIN_DURATION_BEATS, n.durationTicks / ppq),
        velocity: Math.min(1, Math.max(0.05, n.velocity)),
        trackId: id,
        ...(percussion ? { kit: true } : {}),
      })
    }
    tracks.push({ id, name: trackName, program, channel: t.channel, section, noteCount: t.notes.length, mappedBy, instruments: [...used] as NonNullable<ScoreTrack['instruments']> })
    for (const n of trackNotes) notes.push(n) // (spreading a very long list into one call overflows the stack)
  })
  if (notes.length === 0) throw new MidiParseError('This MIDI file has no notes in it.')
  notes.sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi)

  const tempoMap: TempoMark[] = file.tempos.map((t) => ({ beat: t.ticks / ppq, bpm: t.bpm })).filter((t) => t.bpm >= TEMPO_LIMITS[0] && t.bpm <= TEMPO_LIMITS[1]).sort((a, b) => a.beat - b.beat)
  if (tempoMap.length === 0 || tempoMap[0].beat > 0) tempoMap.unshift({ beat: 0, bpm: 120 }) // the MIDI default
  let totalBeats = 0
  for (const n of notes) totalBeats = Math.max(totalBeats, n.startBeat + n.durationBeats)

  const meters = cleanMeters(file.meters.map((m) => ({ beat: m.ticks / ppq, numerator: m.numerator, denominator: m.denominator })))
  let upbeat: number
  if (meters.length > 1 && meters[1].beat <= barLength(meters[0]) + 1e-6 && meters[1].beat < barLength(meters[1]) - 1e-6) {
    // a first bar shorter than the meter that follows it: written out, that is an upbeat
    upbeat = meters[1].beat
    meters.shift()
    meters[0] = { ...meters[0], beat: 0 }
  } else upbeat = findUpbeat(meters.length > 1 ? notes.filter((n) => n.startBeat < meters[1].beat) : notes, meters[0])

  return {
    title: opts.title ?? (file.name || 'Untitled'),
    notes, tempoMap, meters, tracks, totalBeats,
    referenceBpm: mainTempo(tempoMap, totalBeats),
    beatsPerBar: barLength(mainMeter({ meters, totalBeats, beatsPerBar: 4 })),
    upbeat,
  }
}
