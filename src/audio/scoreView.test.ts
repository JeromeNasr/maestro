import { indexScore, visibleNotes } from './scoreView'
import type { Score, ScoreNote } from './score'

const n = (startBeat: number, midi: number, durationBeats = 1, extra: Partial<ScoreNote> = {}): ScoreNote => ({ section: 'strings', midi, startBeat, durationBeats, velocity: 0.6, trackId: 0, ...extra })
const score = (notes: ScoreNote[]): Score => ({ title: 't', notes, tempoMap: [{ beat: 0, bpm: 100 }], meters: [], tracks: [], totalBeats: 100, referenceBpm: 100, beatsPerBar: 4 })

describe('score view helpers', () => {
  it('finds exactly the notes that overlap a window, including long ones that started earlier', () => {
    const notes = [n(0, 60, 20), ...Array.from({ length: 40 }, (_, i) => n(i + 1, 62 + (i % 5)))].sort((a, b) => a.startBeat - b.startBeat)
    const idx = indexScore(score(notes))
    const got = visibleNotes(idx, 10, 13)
    const expected = notes.filter((x) => x.startBeat < 13 && x.startBeat + x.durationBeats > 10)
    expect(got).toEqual(expected)
    expect(got.some((x) => x.startBeat === 0)).toBe(true) // the 20-beat note
    expect(visibleNotes(idx, 500, 510)).toEqual([])
  })
  it('trims extreme pitches from the displayed range and never makes it tiny', () => {
    const notes = Array.from({ length: 200 }, (_, i) => n(i, 60 + (i % 12)))
    notes.push(n(201, 108))
    const idx = indexScore(score(notes))
    expect(idx.hi).toBeLessThan(108)
    const flat = indexScore(score([n(0, 60), n(1, 60)]))
    expect(flat.hi - flat.lo).toBeGreaterThanOrEqual(12)
    expect(indexScore(score([])).hi).toBeGreaterThan(indexScore(score([])).lo)
  })
})
