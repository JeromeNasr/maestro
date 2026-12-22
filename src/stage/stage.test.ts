import { INSTRUMENT_IDS } from '@/audio/instruments'
import type { Score } from '@/audio/score'
import { noteCell, seatAt, SEATS } from './geometry'
import { NoteTrack } from './noteTrack'
import { openingNotes } from './opening'
import { drawMotion, place } from './renderer'

const mid = (s: (typeof SEATS)[number]) => {
  const a = (((s.a0 + s.a1) / 2) * Math.PI) / 180
  const r = (s.r0 + s.r1) / 2
  return [r * Math.cos(a), r * Math.sin(a)] as const
}
const score = {
  totalBeats: 16, beatsPerBar: 4, referenceBpm: 100,
  notes: [
    { section: 'strings', instrument: 'violins', midi: 60, startBeat: 0, durationBeats: 2, velocity: 0.8 },
    { section: 'strings', instrument: 'violins', midi: 84, startBeat: 2, durationBeats: 1, velocity: 0.8 },
    { section: 'percussion', instrument: 'cymbals', midi: 49, startBeat: 4, durationBeats: 0.05, velocity: 1, kit: true },
  ],
} as unknown as Score

describe('the stage', () => {
  it('has exactly one seat for every instrument, none overlapping', () => {
    expect(SEATS.map((s) => s.id).sort()).toEqual([...INSTRUMENT_IDS].sort())
    for (const s of SEATS) expect(seatAt(...mid(s))?.id).toBe(s.id)
    for (const a of SEATS) for (const b of SEATS) if (a !== b && a.r0 < b.r1 && b.r0 < a.r1) expect(a.a1 <= b.a0 || b.a1 <= a.a0).toBe(true)
  })
  it('nobody sits on the podium or outside the hall', () => {
    expect(seatAt(0, 0)).toBeNull()
    expect(seatAt(0, 0.5)).toBeNull()
    expect(seatAt(2, -2)).toBeNull()
  })
  it('puts low notes to the left of a desk and high notes to the right, always inside it', () => {
    const v = SEATS[0]
    const lo = noteCell(v, 60, 60, 84)
    const hi = noteCell(v, 84, 60, 84)
    expect(lo[0]).toBeCloseTo(v.a0)
    expect(hi[1]).toBeCloseTo(v.a1)
    expect(hi[0]).toBeGreaterThan(lo[0])
    expect(noteCell(v, 200, 60, 84)[1]).toBeLessThanOrEqual(v.a1 + 1e-9)
  })
  it('lights exactly the notes the score has at that moment; short drum hits stay visible', () => {
    const t = new NoteTrack(score)
    expect(t.at(1).map((n) => n.midi)).toEqual([60])
    expect(t.at(2.5).map((n) => n.midi)).toEqual([84])
    expect(t.at(3.5)).toEqual([])
    expect(t.at(4.3).map((n) => n.id)).toEqual(['cymbals'])
    expect(t.plays('tuba')).toBe(false)
  })
  it('a muted family does not light up', () => {
    const count = (level: number) => {
      let fills = 0
      const ctx = new Proxy({}, { get: (_t, k) => (k === 'fill' ? () => fills++ : () => undefined), set: () => true }) as unknown as CanvasRenderingContext2D
      const t = new NoteTrack(score)
      drawMotion(ctx, 400, 200, t, { sounding: t.at(1), levels: { strings: level, woodwinds: 0, brass: 0, percussion: 0 }, ring: null, baton: null, trail: [] })
      return fills
    }
    expect(count(0.5)).toBe(1)
    expect(count(0)).toBe(0)
  })
  it('fits any shape of box', () => {
    for (const [w, h] of [[300, 600], [1600, 300], [800, 420]]) {
      const p = place(w, h)
      expect(p.cx - p.R).toBeGreaterThanOrEqual(0)
      expect(p.cy - p.R).toBeGreaterThanOrEqual(0)
    }
  })
  it('the opening on the front page is Beethoven’s: three Sols and a Mi♭, three Fas and a Re', () => {
    const v = openingNotes().filter((n) => n.id === 'violins').map((n) => n.midi)
    expect(v).toEqual([67, 67, 67, 63, 65, 65, 65, 62])
  })
})
