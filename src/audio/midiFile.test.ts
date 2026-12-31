import { readdirSync, readFileSync } from 'node:fs'
import { Midi } from '@tonejs/midi'
import { rng } from '@/test/fixtures'
import { parseMidi } from './midi'
import { MidiParseError, readMidiFile } from './midiFile'

const ascii = (s: string) => [...Buffer.from(s, 'utf8')]
const chunk = (id: string, d: number[]) => [...ascii(id), (d.length >>> 24) & 255, (d.length >>> 16) & 255, (d.length >>> 8) & 255, d.length & 255, ...d]
const header = (tracks: number, format = 1, division = [1, 0xe0]) => chunk('MThd', [0, format, 0, tracks, ...division])
const name = (s: string) => [0, 0xff, 3, ascii(s).length, ...ascii(s)]
const END = [0, 0xff, 0x2f, 0]
/** `n` quavers one after the other, upwards from `pitch`. */
const quavers = (channel: number, pitch: number, n = 6) => Array.from({ length: n }, (_, i) => [0, 0x90 | channel, pitch + i, 80, 0x81, 0x70, 0x80 | channel, pitch + i, 0]).flat()
const file = (...bytes: number[][]) => Uint8Array.from(bytes.flat())

/** What the reference library makes of the same bytes. */
function reference(b: Uint8Array) {
  const m = new Midi(b)
  return {
    ppq: m.header.ppq,
    tempos: m.header.tempos.map((t) => [t.ticks, t.bpm]),
    meters: m.header.timeSignatures.map((t) => [t.ticks, ...t.timeSignature]),
    parts: m.tracks.filter((t) => t.notes.length).map((t) => ({ channel: t.channel, program: t.channel === 9 ? null : t.instrument.number, notes: sorted(t.notes) })),
  }
}
const sorted = (notes: { midi: number; ticks: number; durationTicks: number; velocity: number }[]) =>
  notes.map((n) => [n.ticks, n.midi, n.durationTicks, Math.round(n.velocity * 127)]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3])
function ours(b: Uint8Array) {
  const f = readMidiFile(b)
  return {
    ppq: f.ticksPerBeat,
    tempos: f.tempos.map((t) => [t.ticks, t.bpm]),
    meters: f.meters.map((t) => [t.ticks, t.numerator, t.denominator]),
    parts: f.parts.map((p) => ({ channel: p.channel, program: p.channel === 9 ? null : p.program, notes: sorted(p.notes) })),
  }
}

describe('reading MIDI files, compared with an established library', () => {
  it.each(readdirSync('public/midi').filter((f) => f.endsWith('.mid')))('%s: the same notes, tempos, meters and instruments', (f) => {
    const b = new Uint8Array(readFileSync(`public/midi/${f}`))
    expect(ours(b)).toEqual(reference(b))
    expect(readMidiFile(b).parts.map((p) => p.name)).toEqual(new Midi(b).tracks.filter((t) => t.notes.length).map((t) => t.name))
  })

  it('200 files of random notes, overlapping, repeated and struck again at the same moment', () => {
    const r = rng(5)
    for (let k = 0; k < 200; k++) {
      const m = new Midi()
      m.header.setTempo(40 + Math.floor(r() * 160))
      m.header.timeSignatures.push({ ticks: 0, timeSignature: [2 + Math.floor(r() * 5), 4] })
      for (let i = 0; i < 1 + Math.floor(r() * 4); i++) {
        const t = m.addTrack()
        t.channel = [0, 3, 9, 15][i]
        t.instrument.number = i * 20
        t.name = `Part ${i}`
        for (let n = 0; n < 40; n++) t.addNote({ midi: 60 + Math.floor(r() * 4), ticks: Math.floor(r() * 40) * 120, durationTicks: 60 + Math.floor(r() * 4) * 120, velocity: (1 + Math.floor(r() * 126)) / 127 })
      }
      const b = m.toArray()
      expect(ours(b)).toEqual(reference(b))
    }
  })
})

describe('reading MIDI files as other programs write them', () => {
  /** Name, reset controllers, instrument, volume, and only then the notes: this is what MuseScore writes. */
  const part = (title: string, channel: number, program: number, pitch: number) =>
    chunk('MTrk', [...name(title), 0, 0xb0 | channel, 121, 0, 0, 0xc0 | channel, program, 0, 0xb0 | channel, 7, 100, ...quavers(channel, pitch), ...END])

  it('keeps the name of a track that sets a controller before its instrument, so the violas are violas', () => {
    const s = parseMidi(file(header(6), part('Violins I', 0, 48, 72), part('Violins II', 1, 48, 67), part('Violas', 2, 48, 64), part('Violoncellos', 3, 48, 50), part('Contrabasses', 4, 48, 45), part('Flöte', 5, 73, 74)))
    expect(s.tracks.map((t) => t.name)).toEqual(['Violins I', 'Violins II', 'Violas', 'Violoncellos', 'Contrabasses', 'Flöte'])
    // they used to be called "string ensemble 1", with violins playing for the violas, violas for the cellos and cellos for the basses
    expect(s.tracks.map((t) => t.instruments![0])).toEqual(['violins', 'violins2', 'violas', 'cellos', 'basses', 'flutes'])
  })

  it('a track that changes from bow to pizzicato keeps its name in both', () => {
    const f = readMidiFile(file(header(1), chunk('MTrk', [...name('Viola'), 0, 0xc0, 41, ...quavers(0, 60), 0, 0xc0, 45, ...quavers(0, 60), ...END])))
    expect(f.parts.map((p) => [p.name, p.program, p.notes.length])).toEqual([['Viola', 41, 6], ['Viola', 45, 6]])
  })

  it('one track for everybody (format 0): the title is not an instrument', () => {
    const f = readMidiFile(file(header(1, 0), chunk('MTrk', [...name('Concerto for two horns'), 0, 0xc0, 40, 0, 0xc1, 60, ...quavers(0, 70), ...quavers(1, 50), ...quavers(9, 36), ...END])))
    expect(f.name).toBe('Concerto for two horns')
    expect(f.parts.map((p) => p.name)).toEqual(['Violin', 'French horn', 'Drums'])
  })

  it('names in UTF-8 and in the old Windows alphabet', () => {
    const old = [0, 0xff, 3, 5, 0x46, 0x6c, 0xf6, 0x74, 0x65] // "Flöte"
    expect(readMidiFile(file(header(1), chunk('MTrk', [...old, ...quavers(0, 70), ...END]))).parts[0].name).toBe('Flöte')
    expect(readMidiFile(file(header(1), chunk('MTrk', [...name('Violín'), ...quavers(0, 70), ...END]))).parts[0].name).toBe('Violín')
  })

  it('running status, "note on" with velocity 0 for the end of a note, sound-system messages and unknown chunks', () => {
    const f = readMidiFile(file(header(1), chunk('XYZW', [1, 2, 3]), chunk('MTrk', [0, 0xf0, 3, 0x7e, 9, 0xf7, 0, 0x90, 60, 64, 120, 60, 0, 0, 62, 64, 120, 62, 0, ...END]), chunk('XFIH', [9])))
    expect(f.parts[0].notes).toEqual([
      { midi: 60, ticks: 0, durationTicks: 120, velocity: 64 / 127 },
      { midi: 62, ticks: 120, durationTicks: 120, velocity: 64 / 127 },
    ])
  })

  it('a file that was cut off plays as far as it goes; a note that never ends is left out', () => {
    const whole = file(header(1), chunk('MTrk', [...quavers(0, 60, 40), ...END]))
    for (let cut = 40; cut < whole.length; cut += 7) {
      const f = readMidiFile(whole.slice(0, cut))
      const n = f.parts[0]?.notes ?? []
      expect(n.every((x, i) => x.midi === 60 + i && x.durationTicks === 240)).toBe(true)
      expect(n.length).toBe(Math.floor((cut - 22) / 9))
    }
  })
})

describe('files that cannot be read', () => {
  it('says what is wrong in words', () => {
    const refuse = (b: Uint8Array, why: RegExp) => {
      expect(() => parseMidi(b)).toThrow(MidiParseError)
      expect(() => parseMidi(b)).toThrow(why)
    }
    refuse(file(ascii('ID3 this is a song renamed to .mid')), /not a MIDI file/)
    refuse(new Uint8Array(0), /not a MIDI file/)
    refuse(file(header(1, 1, [0xe7, 0x28]), chunk('MTrk', [...quavers(0, 60), ...END])), /film frames/)
    refuse(file(header(1, 1, [0, 0]), chunk('MTrk', [...quavers(0, 60), ...END])), /film frames/)
    refuse(file(header(1), chunk('MTrk', [0, 0x90, 200, 80, ...END])), /damaged/)
    refuse(file(header(1), chunk('MTrk', [0, 0xf5, 1, ...END])), /damaged/)
    refuse(file(header(1), chunk('MTrk', [0, 60, 80, ...END])), /damaged/)
    refuse(file(header(1), chunk('MTrk', END)), /no notes/)
  })

  it('3000 damaged files are read or refused, without a note that no instrument has', () => {
    const files = ['evening-minuet', 'aurora-etude', 'mozart-nachtmusik-ii'].map((f) => new Uint8Array(readFileSync(`public/midi/${f}.mid`)))
    const r = rng(11)
    for (let k = 0; k < 3000; k++) {
      const src = files[k % 3]
      const b = src.slice(0, r() < 0.3 ? Math.floor(r() * src.length) : src.length)
      for (let i = 0; i < 4; i++) b[Math.floor(r() * (r() < 0.4 ? 60 : b.length))] = Math.floor(r() * 256)
      try {
        const f = readMidiFile(b)
        expect(f.parts.every((p) => p.notes.every((n) => n.midi >= 0 && n.midi <= 127 && n.durationTicks >= 0 && n.velocity > 0))).toBe(true)
      } catch (e) {
        expect(e).toBeInstanceOf(MidiParseError)
      }
    }
  })
})

describe('very large files', () => {
  it('300 000 notes in one track are read in well under a second, not in minutes', () => {
    const body: number[] = []
    for (let i = 0; i < 300_000; i++) body.push(0, 0x90, 40 + (i % 40), 80, 60, 0x80, 40 + (i % 40), 0)
    const b = file(header(1), [...ascii('MTrk'), 0, 0x24, 0x9f, 0x04])
    const all = new Uint8Array(b.length + body.length + 4)
    all.set(b)
    all.set(body, b.length)
    all.set(END, b.length + body.length)
    const t0 = performance.now()
    expect(readMidiFile(all).parts[0].notes).toHaveLength(300_000)
    expect(performance.now() - t0).toBeLessThan(3000) // (≈ 0.1 s here; the limit leaves room for a busy computer)
  })
})
