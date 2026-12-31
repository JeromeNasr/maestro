import { mainMeter } from '@/audio/bars'
import { nominalDurationSec, type Score } from '@/audio/score'
import { createStore } from '@/lib/store'
import type { LoopNote } from '@/air/loop'
import { beatsInWords, howToConduct } from './meters'
import type { Composition } from './types'

/**
 * Pieces the user loads from their own device (a .mid file). They live only in this tab's memory: nothing is uploaded, stored or
 * remembered, so after a reload they are gone (the picker falls back to the default piece).
 */
export const USER_PREFIX = 'user-'
export const MAX_MIDI_BYTES = 2 * 1024 * 1024
export const MAX_NOTES = 60_000
/** One broken byte can put a note days away from the one before it. */
export const MAX_HOURS = 6

export const userCompositions = createStore<Composition[]>([])
const bytes = new Map<string, ArrayBuffer>()

export const isUserPiece = (id: string) => id.startsWith(USER_PREFIX)
export const userPieceBytes = (id: string) => bytes.get(id)

const titleOf = (fileName: string) => fileName.replace(/\.(mid|midi)$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'My piece'

export class UserPieceError extends Error {}

/** Validate a MIDI file and register it as a selectable piece. Throws UserPieceError with a message to show the user. */
export async function addUserPiece(file: Pick<File, 'name' | 'size' | 'arrayBuffer'>): Promise<Composition> {
  if (!/\.(mid|midi)$/i.test(file.name)) throw new UserPieceError('Choose a MIDI file (.mid or .midi).')
  if (file.size > MAX_MIDI_BYTES) throw new UserPieceError(`That file is ${(file.size / 1048576).toFixed(1)} MB. MAESTRO accepts MIDI files up to ${MAX_MIDI_BYTES / 1048576} MB.`)
  const data = await file.arrayBuffer()
  const { MidiParseError, parseMidi } = await import('@/audio/midi') // the parser is only needed once a file has been chosen
  let score: Score
  try {
    score = parseMidi(data, { title: titleOf(file.name) })
  } catch (e) {
    throw new UserPieceError(e instanceof MidiParseError ? e.message : 'That file could not be read as MIDI.')
  }
  if (score.notes.length > MAX_NOTES) throw new UserPieceError(`That piece has ${score.notes.length.toLocaleString()} notes; MAESTRO handles up to ${MAX_NOTES.toLocaleString()}.`)
  const hours = nominalDurationSec(score) / 3600
  if (hours > MAX_HOURS) throw new UserPieceError(`That piece would last ${Math.round(hours).toLocaleString()} hours. The file is probably damaged.`)
  const m = mainMeter(score)
  const written = `${m.numerator}/${m.denominator}`
  const { pattern, quarters } = howToConduct(m, score.referenceBpm)
  const plain = pattern === written && quarters === 1
  const beats = plain ? null : beatsInWords({ meter: written, beatQuarters: quarters })
  const c: Composition = {
    id: register(data), title: titleOf(file.name), composer: 'Your file', period: 'Contemporary', durationSec: Math.round(nominalDurationSec(score)),
    timeSignature: pattern, difficulty: 'Intermediate',
    description: `Loaded from your device (${score.notes.length.toLocaleString()} notes, ${score.tracks.length} track${score.tracks.length === 1 ? '' : 's'}, about ${Math.round(score.referenceBpm / quarters)} beats a minute).${beats ? ` It is written in ${written}: give ${beats} to the bar.` : ''} It stays in this tab and is never uploaded.`,
    status: 'available', conductingOptions: [pattern], midiUrl: 'user:file', ...(plain ? {} : { meter: written, beatQuarters: quarters }),
    midiLicense: { license: 'Your own file', source: 'Loaded from your device; not stored and not uploaded.', notes: 'Make sure you may use the file you load. MAESTRO does not check its licence.' },
    art: { hue: 'ivory', motif: 'staff' },
  }
  return list(c)
}

function register(data: ArrayBuffer): string {
  const id = `${USER_PREFIX}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  bytes.set(id, data)
  return id
}
function list(c: Composition): Composition {
  userCompositions.set((now) => [c, ...now].slice(0, 8))
  const kept = new Set(userCompositions.get().map((x) => x.id))
  for (const id of bytes.keys()) if (!kept.has(id)) bytes.delete(id)
  return c
}

/** A melody played on the Air page, arranged for the whole orchestra and written as a MIDI file like any other piece. */
export async function addMelody(tune: readonly LoopNote[], drums: readonly LoopNote[] = []): Promise<Composition> {
  const [{ Midi }, { orchestrate }] = await Promise.all([import('@tonejs/midi'), import('@/air/orchestrate')])
  const a = orchestrate(tune, drums)
  if (!a) throw new UserPieceError('Play a melody of at least three notes first.')
  const midi = new Midi()
  midi.header.setTempo(a.bpm)
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] })
  const ppq = midi.header.ppq
  a.parts.forEach((p, i) => {
    const t = midi.addTrack()
    t.name = p.name
    t.channel = p.program === null ? 9 : i % 15 < 9 ? i % 15 : (i % 15) + 1
    if (p.program !== null) t.instrument.number = p.program
    for (const n of p.notes) t.addNote({ midi: n.midi, ticks: Math.round(n.beat * ppq), durationTicks: Math.round(n.beats * ppq), velocity: n.velocity })
  })
  const out = midi.toArray()
  return list({
    id: register(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer), title: 'My melody', composer: 'You, arranged for orchestra by MAESTRO', period: 'Contemporary',
    durationSec: Math.round((a.beats * 60) / a.bpm), timeSignature: '4/4', difficulty: 'Beginner',
    description: 'The melody you played in the air. A flute has it first, then violins, cellos, an oboe over minor chords, the horns, and at last everybody.',
    status: 'available', conductingOptions: ['4/4'], midiUrl: 'user:melody',
    midiLicense: { license: 'Your own melody', source: 'Played on the Air page and arranged in your browser; not uploaded.' },
    art: { hue: 'gold', motif: 'waves' },
  })
}

export function removeUserPiece(id: string) {
  bytes.delete(id)
  userCompositions.set((list) => list.filter((c) => c.id !== id))
}
