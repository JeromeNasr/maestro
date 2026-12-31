import { barsOf } from './bars'
import { instrumentInfo, type InstrumentId } from './instruments'
import type { Score, ScoreNote, TempoMark } from './score'

/**
 * Twists: jokes played on the score before the orchestra sees it. Each one returns a new score, so tempo, loudness, mixer, encore and
 * the drawing all work as usual. Only 'chairs' uses chance (`seed`). Drum-kit notes and untuned percussion keep their pitch and player.
 */
export const TWISTS = [
  { id: 'none', label: 'As written', says: '' },
  { id: 'upside-down', label: 'Upside down', says: 'Every step up is now a step down. Happy tunes turn dark, and dark ones brighten.' },
  { id: 'backwards', label: 'Backwards', says: 'The last note comes first and the first note comes last.' },
  { id: 'mood', label: 'Major and minor swapped', says: 'The same tune in the opposite mood.' },
  { id: 'swing', label: 'Swing', says: 'Every second quaver arrives late, like a jazz band.' },
  { id: 'tubas', label: 'Everyone plays the tuba', says: 'All the tunes, all on tuba. The brass slider now controls everyone.' },
  { id: 'flutes', label: 'Everyone plays the flute', says: 'All the tunes, all on flute. The woodwind slider now controls everyone.' },
  { id: 'chairs', label: 'Musical chairs', says: 'Everyone has picked up somebody else’s instrument. They swap again each time you start.' },
] as const
export type TwistId = (typeof TWISTS)[number]['id']
export const twistInfo = (id: TwistId) => TWISTS.find((t) => t.id === id)!

/** Comfortable sounding ranges (inside what the recordings cover). Notes are moved by whole octaves to fit. */
const RANGE: Partial<Record<InstrumentId, [number, number]>> = {
  violins: [55, 93], violins2: [55, 93], violas: [48, 86], cellos: [36, 77], basses: [28, 62], flutes: [60, 96], oboes: [58, 91],
  clarinets: [50, 91], bassoons: [40, 74], horns: [36, 77], trumpets: [53, 86], trombones: [34, 70], tuba: [28, 62],
}
const fit = (midi: number, id: InstrumentId): number => {
  const [lo, hi] = RANGE[id] ?? [0, 127]
  let m = midi
  while (m < lo) m += 12
  while (m > hi) m -= 12
  return m
}
const lengthOf = (notes: readonly ScoreNote[]) => notes.reduce((t, n) => Math.max(t, n.startBeat + n.durationBeats), 0)
const tuned = (n: ScoreNote) => !n.kit && n.section !== 'percussion'
const mod = (a: number, b: number) => ((a % b) + b) % b

// Krumhansl–Kessler key profiles: how much each degree is heard in a major and in a minor key.
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
const correlation = (a: number[], b: number[]) => {
  const ma = a.reduce((x, y) => x + y) / a.length
  const mb = b.reduce((x, y) => x + y) / b.length
  let ab = 0, aa = 0, bb = 0
  a.forEach((x, i) => { ab += (x - ma) * (b[i] - mb); aa += (x - ma) ** 2; bb += (b[i] - mb) ** 2 })
  return ab / Math.sqrt(aa * bb || 1)
}

/** The main key of a piece, estimated from how long each note name sounds. */
export function findKey(notes: readonly ScoreNote[]): { tonic: number; minor: boolean } {
  const time = new Array<number>(12).fill(0)
  for (const n of notes) if (tuned(n)) time[mod(n.midi, 12)] += Math.min(4, n.durationBeats)
  let best = { tonic: 0, minor: false, r: -Infinity }
  for (let tonic = 0; tonic < 12; tonic++) {
    const seen = time.map((_, i) => time[(i + tonic) % 12])
    for (const minor of [false, true]) {
      const r = correlation(seen, minor ? MINOR : MAJOR)
      if (r > best.r) best = { tonic, minor, r }
    }
  }
  return { tonic: best.tonic, minor: best.minor }
}

const mapTuned = (s: Score, f: (n: ScoreNote) => ScoreNote): Score => ({ ...s, notes: s.notes.map((n) => (tuned(n) ? f(n) : n)) })

function upsideDown(s: Score): Score {
  const { tonic } = findKey(s.notes)
  // Mirror so that the home chord lands on itself with the opposite third (do mi sol ↔ sol mi♭ do): the harmony stays a harmony.
  const pitches = new Map<string, number[]>()
  const desk = (n: ScoreNote) => `${n.trackId}/${n.instrument}`
  for (const n of s.notes) if (tuned(n)) pitches.set(desk(n), [...(pitches.get(desk(n)) ?? []), n.midi])
  const middle = new Map([...pitches].map(([k, v]) => [k, v.sort((a, b) => a - b)[v.length >> 1]]))
  return mapTuned(s, (n) => {
    const want = 2 * middle.get(desk(n))! - n.midi
    const pc = mod(2 * tonic + 7 - n.midi, 12)
    const up = mod(pc - want, 12)
    const midi = want + (up > 6 ? up - 12 : up)
    return { ...n, midi: n.instrument ? fit(midi, n.instrument) : midi }
  })
}

function backwards(s: Score): Score {
  const bars = barsOf(s)
  const end = bars[bars.length - 1].start + bars[bars.length - 1].length // on a bar line, so the bars turn round with the music
  const notes = s.notes.map((n) => ({ ...n, startBeat: Math.max(0, end - n.startBeat - n.durationBeats) })).sort((a, b) => a.startBeat - b.startBeat)
  const marks = s.tempoMap.filter((m) => m.beat < end)
  const tempoMap: TempoMark[] = marks.map((m, i) => ({ beat: end - (marks[i + 1]?.beat ?? end), bpm: m.bpm })).reverse()
  const meters = s.meters.map((m, i) => ({ ...m, beat: Math.max(0, end - (s.meters[i + 1]?.beat ?? end)) })).reverse()
  return { ...s, notes, meters, upbeat: 0, tempoMap: tempoMap.length ? tempoMap : s.tempoMap, totalBeats: lengthOf(notes) }
}

function mood(s: Score): Score {
  const { tonic, minor } = findKey(s.notes)
  const shift: Record<number, number> = minor ? { 3: 1, 8: 1, 10: 1 } : { 4: -1, 9: -1, 11: -1 }
  return mapTuned(s, (n) => ({ ...n, midi: n.midi + (shift[mod(n.midi - tonic, 12)] ?? 0) }))
}

/** Straight halves of a beat become two thirds and one third. Order is kept: later notes stay later. */
export const swingBeat = (b: number): number => {
  const whole = Math.floor(b + 1e-6)
  const f = Math.max(0, b - whole)
  return whole + (f < 0.5 ? (f * 4) / 3 : 2 / 3 + ((f - 0.5) * 2) / 3)
}
function swing(s: Score): Score {
  const notes = s.notes.map((n) => {
    const startBeat = swingBeat(n.startBeat)
    return { ...n, startBeat, durationBeats: Math.max(0.05, swingBeat(n.startBeat + n.durationBeats) - startBeat) }
  })
  return { ...s, notes, totalBeats: lengthOf(notes) }
}

/** Give notes to other players. Two players landing on the same note at the same moment sound it once. */
function recast(s: Score, to: (id: InstrumentId) => InstrumentId): Score {
  const taken = new Set<string>()
  const notes: ScoreNote[] = []
  for (const n of s.notes) {
    if (!tuned(n) || !n.instrument) {
      notes.push(n)
      continue
    }
    const instrument = to(n.instrument)
    const midi = fit(n.midi, instrument)
    const key = `${instrument}/${midi}/${n.startBeat.toFixed(3)}`
    if (taken.has(key)) continue
    taken.add(key)
    notes.push({ ...n, midi, instrument, section: instrumentInfo(instrument).section })
  }
  const tracks = s.tracks.map((t) => {
    if (t.section === 'percussion' || !t.instruments?.length) return t
    const instruments = [...new Set(t.instruments.map(to))]
    return { ...t, instruments, section: instrumentInfo(instruments[0]).section }
  })
  return { ...s, notes, tracks }
}

function chairs(s: Score, seed: number): Score {
  const players = [...new Set(s.notes.flatMap((n) => (tuned(n) && n.instrument ? [n.instrument] : [])))]
  let x = (seed * 7919 + 17) >>> 0
  const order = [...players]
  for (let i = order.length - 1; i > 0; i--) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    const j = Math.floor((x / 2 ** 32) * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  // everybody takes the instrument of the next player in a random circle, so nobody keeps their own
  return recast(s, (id) => order[(order.indexOf(id) + 1) % order.length])
}

export function applyTwist(s: Score, twist: TwistId, seed = 0): Score {
  if (!s.notes.length) return s
  switch (twist) {
    case 'none': return s
    case 'upside-down': return upsideDown(s)
    case 'backwards': return backwards(s)
    case 'mood': return mood(s)
    case 'swing': return swing(s)
    case 'tubas': return recast(s, () => 'tuba')
    case 'flutes': return recast(s, () => 'flutes')
    case 'chairs': return chairs(s, seed)
  }
}
