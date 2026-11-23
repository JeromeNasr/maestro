import { shapeExpression } from './expression'
import { mapBpmAt, nominalDurationSec, type Score, type ScoreNote } from './score'

const note = (startBeat: number, extra: Partial<ScoreNote> = {}): ScoreNote => ({ section: 'strings', midi: 60, startBeat, durationBeats: 1, velocity: 0.6, trackId: 0, ...extra })
function score(bars = 16, bpb = 4): Score {
  const notes: ScoreNote[] = []
  for (let b = 0; b < bars * bpb; b++) notes.push(note(b))
  notes.push(note(0, { kit: true, midi: 36, velocity: 0.8 }))
  return { title: 't', notes, tempoMap: [{ beat: 0, bpm: 100 }], meters: [{ beat: 0, numerator: bpb, denominator: 4 }], tracks: [], totalBeats: bars * bpb, referenceBpm: 100, beatsPerBar: bpb }
}

describe('shapeExpression', () => {
  it("'off' returns the very same score", () => {
    const s = score()
    expect(shapeExpression(s, 'off')).toBe(s)
  })
  it('never changes pitches, positions or lengths, and leaves drum hits alone', () => {
    const s = score()
    const e = shapeExpression(s, 'natural')
    expect(e.notes).toHaveLength(s.notes.length)
    e.notes.forEach((n, i) => {
      expect([n.midi, n.startBeat, n.durationBeats, n.section]).toEqual([s.notes[i].midi, s.notes[i].startBeat, s.notes[i].durationBeats, s.notes[i].section])
    })
    expect(e.notes.find((n) => n.kit)!.velocity).toBe(0.8)
    expect(e.totalBeats).toBe(s.totalBeats)
    expect(e.referenceBpm).toBe(100)
  })
  it('is deterministic', () => {
    expect(shapeExpression(score(), 'natural')).toEqual(shapeExpression(score(), 'natural'))
  })
  it('keeps velocities in range, leans on beat 1, and swells to the middle of a phrase', () => {
    const e = shapeExpression(score(), 'natural')
    const v = (beat: number) => e.notes.find((n) => !n.kit && n.startBeat === beat)!.velocity
    for (const n of e.notes) expect(n.velocity).toBeGreaterThan(0)
    for (const n of e.notes) expect(n.velocity).toBeLessThanOrEqual(1)
    expect(v(8)).toBeGreaterThan(v(9)) // beat 1 of bar 3 louder than its beat 2 (same phrase region)
    expect(v(8)).toBeGreaterThan(v(1)) // mid-phrase fuller than the start of the phrase
    expect(new Set(e.notes.map((n) => n.velocity)).size).toBeGreaterThan(4)
  })
  it('slows the last bar of each phrase slightly and is back on time in the next phrase', () => {
    const e = shapeExpression(score(), 'natural')
    expect(mapBpmAt(e, 0)).toBe(100)
    expect(mapBpmAt(e, 14.5)).toBeLessThan(100) // beats 12-16, the last bar of the first phrase
    expect(mapBpmAt(e, 14.5)).toBeGreaterThan(94)
    expect(mapBpmAt(e, 11.5)).toBe(100) // earlier bars of the phrase are untouched
    expect(mapBpmAt(e, 16)).toBe(100) // next phrase starts on time
    expect(mapBpmAt(e, 62)).toBeLessThan(mapBpmAt(e, 14.5)) // the end of the piece slows more
    expect(mapBpmAt(e, 62)).toBeGreaterThan(80)
  })
  it('adds only a few percent to the length of the piece', () => {
    const s = score()
    const ratio = nominalDurationSec(shapeExpression(s, 'natural')) / nominalDurationSec(s)
    expect(ratio).toBeGreaterThan(1.005)
    expect(ratio).toBeLessThan(1.06)
  })
  it("respects the composer's own tempo map", () => {
    const s = { ...score(), tempoMap: [{ beat: 0, bpm: 100 }, { beat: 32, bpm: 50 }] }
    const e = shapeExpression(s, 'natural')
    expect(mapBpmAt(e, 32)).toBe(50)
    expect(mapBpmAt(e, 46)).toBeLessThan(50)
  })
})
