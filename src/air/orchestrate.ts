import type { InstrumentId } from '@/audio/instruments'
import { BEAT, LOOP_BEATS, type LoopNote } from './loop'

/**
 * A melody of four bars, written out for the whole orchestra: chords are found that fit it, and then it travels from a lone flute to
 * everybody at once. Everything follows from the notes that were played, so the same melody always gives the same piece. Pure.
 */
export interface PartNote { midi: number; beat: number; beats: number; velocity: number }
export interface Part { name: string; /** General MIDI program; null = drum kit. */ program: number | null; notes: PartNote[] }
export interface Arrangement { bpm: number; beats: number; parts: Part[]; /** One root (0 = Do) per bar of the melody. */ harmony: string[] }

export const MIN_MELODY = 3
const BAR = 4
const BARS = LOOP_BEATS / BAR

interface Tone { midi: number; beat: number; beats: number }

/** One voice, on the half beat: where two notes begin together the upper one is the tune, and a note ends where the next begins. */
export function melodyOf(notes: readonly LoopNote[]): Tone[] {
  const at = new Map<number, Tone>()
  for (const n of notes) {
    if (n.hit) continue
    const beat = (Math.round((n.at / BEAT) * 2) / 2) % LOOP_BEATS
    const beats = Math.max(0.5, Math.round((n.seconds / BEAT) * 2) / 2)
    const was = at.get(beat)
    if (!was || n.midi > was.midi) at.set(beat, { midi: Math.round(n.midi), beat, beats })
  }
  const line = [...at.values()].sort((a, b) => a.beat - b.beat)
  return line.map((n, i) => ({ ...n, beats: Math.min(n.beats, (line[i + 1]?.beat ?? LOOP_BEATS) - n.beat) }))
}

/** Which layer is the tune: the one with the highest notes. -1 = nothing here can be sung. */
export function tuneLayer(layers: readonly { notes: readonly LoopNote[] }[]): number {
  let best = -1
  let top = -Infinity
  layers.forEach((l, i) => {
    const m = melodyOf(l.notes)
    const mean = m.reduce((a, n) => a + n.midi, 0) / (m.length || 1)
    if (m.length >= MIN_MELODY && mean > top) [best, top] = [i, mean]
  })
  return best
}

const CHORDS = { C: [0, 4, 7], Dm: [2, 5, 9], Em: [4, 7, 11], F: [5, 9, 0], G: [7, 11, 2], Am: [9, 0, 4] } as const
type Chord = keyof typeof CHORDS
const NAMES = Object.keys(CHORDS) as Chord[]
const pc = (m: number) => ((m % 12) + 12) % 12

/** The best-fitting chord for each bar: long notes and first beats count most; bars should move, begin at home and lean forward at the end. */
export function harmonise(tune: readonly Tone[], mood: 'bright' | 'dark'): Chord[] {
  const fit = (bar: number, c: Chord): number => {
    let s = 0
    for (const n of tune) {
      const from = Math.max(n.beat, bar * BAR)
      const to = Math.min(n.beat + n.beats, (bar + 1) * BAR)
      if (to <= from) continue
      const w = (to - from) * (from === bar * BAR ? 1.6 : 1)
      s += (CHORDS[c] as readonly number[]).includes(pc(n.midi)) ? w : -0.7 * w
    }
    if (mood === 'dark') s += c === 'Am' ? 1.6 : c === 'Dm' || c === 'Em' ? 1.1 : c === 'C' ? -1.6 : 0
    else if (c === 'Em') s -= 0.6
    if (bar === 0 && c === (mood === 'dark' ? 'Am' : 'C')) s += 1.2
    if (bar === BARS - 1 && c === 'G') s += 0.8
    return s
  }
  let paths: { score: number; path: Chord[] }[] = NAMES.map((c) => ({ score: fit(0, c), path: [c] }))
  for (let b = 1; b < BARS; b++) {
    paths = NAMES.map((c) => {
      const from = paths.map((p) => ({ score: p.score + fit(b, c) - (p.path[b - 1] === c ? 0.9 : 0), path: p.path })).reduce((x, y) => (y.score > x.score ? y : x))
      return { score: from.score, path: [...from.path, c] }
    })
  }
  return paths.reduce((x, y) => (y.score > x.score ? y : x)).path
}

/** Whole octaves only: the tune as a whole moves near `centre`, and a note outside the instrument's range folds back in. */
function place(tune: readonly Tone[], centre: number, [lo, hi]: readonly [number, number]): Tone[] {
  const sorted = tune.map((n) => n.midi).sort((a, b) => a - b)
  const shift = Math.round((centre - sorted[sorted.length >> 1]) / 12) * 12
  return tune.map((n) => {
    let midi = n.midi + shift
    while (midi < lo) midi += 12
    while (midi > hi) midi -= 12
    return { ...n, midi }
  })
}
/** The chord note nearest to `centre`. */
const near = (tone: number, centre: number) => centre + ((pc(tone - centre) + 6) % 12) - 6

const PLAYERS = {
  flute: ['Flutes', 73, [60, 96]], oboe: ['Oboes', 68, [58, 91]], clarinet: ['Clarinets', 71, [50, 91]], bassoon: ['Bassoons', 70, [40, 74]],
  horn: ['Horns', 60, [36, 77]], trumpet: ['Trumpets', 56, [53, 86]], trombone: ['Trombones', 57, [40, 70]], tuba: ['Tuba', 58, [28, 62]],
  violin: ['Violins I', 40, [55, 93]], violin2: ['Violins II', 40, [55, 93]], viola: ['Violas', 41, [48, 86]], cello: ['Cellos', 42, [36, 77]], bass: ['Basses', 43, [28, 62]],
  timpani: ['Timpani', 47, [38, 57]], kit: ['Percussion', null, [0, 127]],
} as const satisfies Record<string, readonly [string, number | null, readonly [number, number]]>
type Player = keyof typeof PLAYERS

const SNARE = 38
const BASS_DRUM = 36
const CYMBALS = 49
const TRIANGLE = 81
const KIT: Partial<Record<InstrumentId, number>> = { snareDrum: SNARE, bassDrum: BASS_DRUM, cymbals: CYMBALS, triangle: TRIANGLE }

export function orchestrate(notes: readonly LoopNote[], drums: readonly LoopNote[] = []): Arrangement | null {
  const tune = melodyOf(notes)
  if (tune.length < MIN_MELODY) return null
  const bright = harmonise(tune, 'bright')
  const dark = harmonise(tune, 'dark')
  const out = new Map<Player, PartNote[]>()
  const add = (who: Player, midi: number, beat: number, beats: number, velocity: number) => {
    if (!out.has(who)) out.set(who, [])
    out.get(who)!.push({ midi, beat, beats, velocity })
  }
  let at = 0 // the beat where the present section begins

  const sing = (who: Player, centre: number, v: number) => {
    for (const n of place(tune, centre, PLAYERS[who][2])) add(who, n.midi, at + n.beat, n.beats * 0.96, v)
  }
  /** A second voice below the tune: the nearest chord note at least a third down. */
  const second = (who: Player, centre: number, v: number, chords: readonly Chord[]) => {
    for (const n of place(tune, centre, PLAYERS[who][2])) {
      const chord = CHORDS[chords[Math.floor(n.beat / BAR)]] as readonly number[]
      let midi = n.midi - 3
      while (!chord.includes(pc(midi))) midi--
      if (midi >= PLAYERS[who][2][0]) add(who, midi, at + n.beat, n.beats * 0.96, v)
    }
  }
  type Rhythm = readonly (readonly [from: number, beats: number])[]
  const LONG: Rhythm = [[0, 3.9]]
  const HALVES: Rhythm = [[0, 1.9], [2, 1.9]]
  const PULSE: Rhythm = [[0, 0.8], [1, 0.8], [2, 0.8], [3, 0.8]]
  const AFTER: Rhythm = [[1, 0.6], [3, 0.6]]
  /** One note of each bar's chord: which = 0 root, 1 third, 2 fifth. */
  const chord = (who: Player, which: number, centre: number, rhythm: Rhythm, v: number, chords: readonly Chord[]) => {
    chords.forEach((c, bar) => rhythm.forEach(([from, beats]) => add(who, near(CHORDS[c][which], centre), at + bar * BAR + from, beats, from === 0 ? v : v * 0.86)))
  }
  const strings = (v: number, rhythm: Rhythm, chords: readonly Chord[]) => {
    chord('viola', 1, 62, rhythm, v, chords)
    chord('viola', 2, 57, rhythm, v, chords)
    chord('cello', 0, 48, LONG, v, chords)
  }

  // Two bars of quiet steps, so the conductor can feel the beat before the tune comes.
  chord('viola', 1, 62, PULSE, 0.34, ['C', 'C'])
  chord('viola', 2, 57, PULSE, 0.34, ['C', 'C'])
  chord('cello', 0, 48, HALVES, 0.38, ['C', 'C'])
  chord('bass', 0, 36, LONG, 0.36, ['C', 'C'])
  at += 2 * BAR

  // 1. A flute alone with the strings.
  sing('flute', 77, 0.55)
  strings(0.34, LONG, bright)
  at += LOOP_BEATS

  // 2. The violins take it up.
  sing('violin', 74, 0.66)
  second('violin2', 74, 0.5, bright)
  strings(0.42, PULSE, bright)
  chord('bass', 0, 36, HALVES, 0.5, bright)
  chord('clarinet', 2, 64, LONG, 0.36, bright)
  at += LOOP_BEATS

  // 3. The cellos, with short answers above them.
  sing('cello', 55, 0.72)
  chord('violin', 2, 74, AFTER, 0.4, bright)
  chord('violin2', 1, 67, AFTER, 0.4, bright)
  chord('bass', 0, 36, HALVES, 0.46, bright)
  chord('horn', 0, 53, LONG, 0.36, bright)
  at += LOOP_BEATS

  // 4. A shadow passes: the same tune over minor chords.
  sing('oboe', 72, 0.56)
  chord('clarinet', 1, 62, LONG, 0.4, dark)
  chord('bassoon', 0, 50, LONG, 0.42, dark)
  chord('viola', 2, 57, PULSE, 0.28, dark)
  at += LOOP_BEATS

  // 5. The brass.
  sing('horn', 62, 0.76)
  chord('trombone', 0, 50, HALVES, 0.56, bright)
  chord('trombone', 2, 55, HALVES, 0.54, bright)
  chord('tuba', 0, 38, LONG, 0.56, bright)
  chord('violin', 1, 76, AFTER, 0.5, bright)
  chord('viola', 2, 62, AFTER, 0.5, bright)
  chord('timpani', 0, 45, [[0, 1]], 0.55, bright)
  at += LOOP_BEATS

  // 6. Everybody, with the player's own drums if there are any.
  sing('violin', 80, 0.9)
  sing('trumpet', 70, 0.8)
  sing('flute', 86, 0.8)
  second('violin2', 74, 0.8, bright)
  second('horn', 62, 0.72, bright)
  chord('oboe', 1, 76, HALVES, 0.7, bright)
  chord('clarinet', 2, 67, HALVES, 0.7, bright)
  chord('viola', 1, 62, PULSE, 0.74, bright)
  chord('cello', 0, 45, HALVES, 0.82, bright)
  chord('bass', 0, 36, HALVES, 0.82, bright)
  chord('trombone', 0, 50, HALVES, 0.7, bright)
  chord('trombone', 2, 55, HALVES, 0.7, bright)
  chord('tuba', 0, 38, HALVES, 0.7, bright)
  chord('timpani', 0, 45, HALVES, 0.78, bright)
  add('kit', CYMBALS, at, 3, 0.8)
  const own = drums.filter((d) => d.hit && KIT[d.id] !== undefined)
  if (own.length) for (const d of own) add('kit', KIT[d.id]!, at + (Math.round((d.at / BEAT) * 2) / 2) % LOOP_BEATS, 0.5, Math.min(0.95, 0.35 + 0.6 * d.level))
  else {
    for (let b = 0; b < LOOP_BEATS; b++) add('kit', b % 2 ? SNARE : BASS_DRUM, at + b, 0.5, b % 2 ? 0.5 : 0.66)
  }
  at += LOOP_BEATS

  // Home: two strokes, then one long chord.
  for (const [from, beats] of [[0, 0.8], [2, 0.8], [4, 3.8]] as const) {
    const t = at + from
    const all: [Player, number][] = [['violin', 84], ['violin2', 76], ['viola', 67], ['cello', 48], ['bass', 36], ['flute', 88], ['oboe', 79], ['clarinet', 72], ['bassoon', 48], ['trumpet', 72], ['horn', 60], ['trombone', 55], ['tuba', 36], ['timpani', 48]]
    for (const [who, midi] of all) add(who, midi, t, beats, 0.88)
  }
  add('kit', CYMBALS, at + 4, 3, 0.9)
  add('kit', BASS_DRUM, at + 4, 1, 0.85)
  at += 2 * BAR

  const parts = [...out].map(([who, ns]) => ({ name: PLAYERS[who][0], program: PLAYERS[who][1], notes: ns.sort((a, b) => a.beat - b.beat || a.midi - b.midi) }))
  return { bpm: Math.round(60 / BEAT), beats: at, parts, harmony: bright }
}
