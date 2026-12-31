import { GM_NAMES } from './gmNames'

export class MidiParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MidiParseError'
  }
}

export interface MidiNote {
  midi: number
  ticks: number
  durationTicks: number
  /** 0–1 */
  velocity: number
}

/** The notes of one instrument: one channel with one program. */
export interface MidiPart {
  /** As written in the file, otherwise the name of its General MIDI instrument. */
  name: string
  channel: number
  program: number
  notes: MidiNote[]
}

export interface MidiFile {
  name: string
  ticksPerBeat: number
  tempos: { ticks: number; bpm: number }[]
  meters: { ticks: number; numerator: number; denominator: number }[]
  parts: MidiPart[]
}

const DRUMS = 9

/** Names are written in UTF-8 today and in the Windows alphabet in older files. */
function text(b: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b).trim()
  } catch {
    return new TextDecoder('windows-1252').decode(b).trim()
  }
}

/**
 * The contents of a Standard MIDI File. The app reads the bytes itself because the library it used to have for this paired notes in a time that grew
 * with the square of their number (60 000 notes froze the page for seconds), and lost the name of every track that sets a controller before its
 * instrument, as the files of MuseScore do: their violas then played as violins and their cellos as violas.
 */
export function readMidiFile(b: Uint8Array): MidiFile {
  let at = 0
  // Reading past the end gives zeros; whoever reads checks afterwards whether it still was in the file.
  const byte = () => b[at++] ?? 0
  const number = (bytes: number) => {
    let v = 0
    for (let i = 0; i < bytes; i++) v = v * 256 + byte()
    return v
  }
  const variable = () => {
    let v = 0
    for (let i = 0; i < 4; i++) {
      const x = byte()
      v = v * 128 + (x & 127)
      if (x < 128) return v
    }
    throw new MidiParseError('This MIDI file is damaged.')
  }
  const tag = () => String.fromCharCode(byte(), byte(), byte(), byte())

  if (tag() !== 'MThd') throw new MidiParseError('This is not a MIDI file.')
  const headerEnd = number(4) + 8
  const format = number(2)
  number(2) // how many tracks there are is often wrong, and the file shows it anyway
  const division = number(2)
  if (division === 0 || division & 0x8000) throw new MidiParseError('This MIDI file counts in film frames instead of beats, so it cannot be conducted.')
  at = headerEnd

  const out: MidiFile = { name: '', ticksPerBeat: division, tempos: [], meters: [], parts: [] }
  for (let track = 0; at + 8 <= b.length; ) {
    const kind = tag()
    const length = number(4)
    const end = Math.min(b.length, at + length)
    if (kind === 'MTrk') readTrack(end, track++)
    at = end // (other kinds of chunks are to be skipped, says the standard)
  }
  out.tempos.sort((x, y) => x.ticks - y.ticks)
  out.meters.sort((x, y) => x.ticks - y.ticks)
  return out

  function readTrack(end: number, index: number) {
    let ticks = 0
    let running = 0
    let name = ''
    const program = new Array<number>(16).fill(0)
    const parts = new Map<number, MidiPart>()
    /** Notes still sounding, first come first served, by channel and pitch. */
    const held = new Map<number, { notes: MidiNote[]; next: number }>()

    while (at < end) {
      ticks += variable()
      let status = byte()
      if (status === 0xff) {
        const what = byte()
        const length = variable()
        const from = at
        at += length
        if (at > end || what === 0x2f) break
        if (what === 3 && !name) name = text(b.subarray(from, at))
        else if (what === 0x51 && length === 3) out.tempos.push({ ticks, bpm: 60_000_000 / ((b[from] << 16) + (b[from + 1] << 8) + b[from + 2]) })
        else if (what === 0x58 && length >= 2) out.meters.push({ ticks, numerator: b[from], denominator: 2 ** b[from + 1] })
        continue
      }
      if (status === 0xf0 || status === 0xf7) {
        const length = variable()
        at += length
        continue
      }
      let first: number
      if (status < 0x80) {
        first = status
        status = running
      } else {
        running = status
        first = byte()
      }
      if (status < 0x80 || status > 0xef) throw new MidiParseError('This MIDI file is damaged.')
      const kind = status >> 4
      const channel = status & 15
      const second = kind === 0xc || kind === 0xd ? 0 : byte()
      if (at > end) break
      if (kind === 0xc) program[channel] = first & 127
      if (kind !== 8 && kind !== 9) continue
      if (first > 127) throw new MidiParseError('This MIDI file is damaged.')
      const key = channel * 128 + first
      const queue = held.get(key)
      if (kind === 8 || second === 0) {
        const note = queue?.notes[queue.next]
        if (note) {
          note.durationTicks = ticks - note.ticks
          queue!.next++
        }
        continue
      }
      const note: MidiNote = { midi: first, ticks, durationTicks: -1, velocity: second / 127 }
      if (queue && queue.next < queue.notes.length) queue.notes.push(note)
      else held.set(key, { notes: [note], next: 0 })
      const partKey = channel === DRUMS ? DRUMS * 128 : channel * 128 + program[channel]
      let part = parts.get(partKey)
      if (!part) parts.set(partKey, (part = { name: '', channel, program: program[channel], notes: [] }))
      part.notes.push(note)
    }

    if (index === 0) out.name = name
    // One track for everybody (format 0) carries the title of the piece; otherwise the name is the instrument's, also when it changes from bow to pizzicato.
    const theirs = format === 0 && new Set([...parts.values()].map((p) => p.channel)).size > 1 ? '' : name
    for (const p of parts.values()) {
      p.name = theirs || (p.channel === DRUMS ? 'Drums' : GM_NAMES[p.program])
      p.notes = p.notes.filter((n) => n.durationTicks >= 0) // (a note that never ends is not one)
      if (p.notes.length) out.parts.push(p)
    }
  }
}
