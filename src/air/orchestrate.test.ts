import { parseMidi } from '@/audio/midi'
import { addMelody, removeUserPiece, userPieceBytes } from '@/library/userPiece'
import { BEAT, type LoopNote } from './loop'
import { harmonise, melodyOf, orchestrate, tuneLayer } from './orchestrate'

const line = (midis: (number | null)[], beats = 1, id: LoopNote['id'] = 'violins'): LoopNote[] =>
  midis.flatMap((midi, i) => (midi === null ? [] : [{ id, midi, at: i * beats * BEAT, seconds: beats * BEAT * 0.96, level: 0.4, hit: false }]))
// Ode to Joy, first phrase, one note a beat
const ODE = line([64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62, null])

describe('orchestrate', () => {
  it('keeps one voice: the upper of two together, each ending where the next begins', () => {
    const m = melodyOf([...line([60, 62], 2), { id: 'tuba', midi: 40, at: 0, seconds: 9, level: 1, hit: false }, { id: 'snareDrum', midi: 38, at: 0.65, seconds: 1, level: 1, hit: true }, { id: 'violins', midi: 65, at: 2.5 * BEAT, seconds: 0.1, level: 1, hit: false }])
    expect(m).toEqual([{ midi: 60, beat: 0, beats: 2 }, { midi: 62, beat: 2, beats: 0.5 }, { midi: 65, beat: 2.5, beats: 0.5 }])
  })
  it('finds sensible chords: home first, dominant last; and a darker set for the same notes', () => {
    expect(harmonise(melodyOf(ODE), 'bright')[0]).toBe('C')
    expect(harmonise(melodyOf(ODE), 'bright')[3]).toBe('G')
    expect(harmonise(melodyOf(ODE), 'dark')).toEqual(expect.arrayContaining(['Am']))
    expect(harmonise(melodyOf(ODE), 'dark')).not.toContain('C')
  })
  it('chooses the highest tune, and nothing when there are only drums or two notes', () => {
    expect(tuneLayer([{ notes: line([36, 38, 40]) }, { notes: ODE }, { notes: [] }])).toBe(1)
    expect(tuneLayer([{ notes: line([60, 62]) }])).toBe(-1)
    expect(orchestrate(line([60, 62]))).toBeNull()
  })
  it('every player stays in range and in the key; the tune arrives unchanged in every section', () => {
    for (const tune of [ODE, line([36, 38, 40, 43, 45, 48, 50, 52], 2, 'tuba'), line([72, 74, 76, 79, 81, 84, 86, 88], 2, 'flutes'), line([84, 60, 84], 0.5)]) {
      const a = orchestrate(tune)!
      expect(a).toEqual(orchestrate(tune))
      const range: Record<string, [number, number]> = { 'Violins I': [55, 93], 'Violins II': [55, 93], Violas: [48, 86], Cellos: [36, 77], Basses: [28, 62], Flutes: [60, 96], Oboes: [58, 91], Clarinets: [50, 91], Bassoons: [40, 74], Horns: [36, 77], Trumpets: [53, 86], Trombones: [40, 70], Tuba: [28, 62], Timpani: [38, 57], Percussion: [0, 127] }
      for (const p of a.parts) for (const n of p.notes) {
        expect([p.name, n.midi, n.midi >= range[p.name][0] && n.midi <= range[p.name][1]]).toEqual([p.name, n.midi, true])
        if (p.program !== null) expect([0, 2, 4, 5, 7, 9, 11]).toContain(n.midi % 12)
        expect(n.beat + n.beats).toBeLessThanOrEqual(a.beats)
        expect(n.velocity > 0 && n.velocity <= 1).toBe(true)
      }
      const flute = a.parts.find((p) => p.name === 'Flutes')!.notes.filter((n) => n.beat >= 8 && n.beat < 24)
      const m = melodyOf(tune)
      expect(flute.map((n) => [n.midi % 12, n.beat - 8])).toEqual(m.map((n) => [n.midi % 12, n.beat]))
    }
  })
  it('uses the drums that were played, in the last chorus only', () => {
    const own: LoopNote[] = [0, 3.5].map((b) => ({ id: 'triangle', midi: 81, at: b * BEAT, seconds: 1, level: 0.8, hit: true }))
    const kit = orchestrate(ODE, own)!.parts.find((p) => p.program === null)!.notes
    expect(kit.filter((n) => n.midi === 81).map((n) => n.beat)).toEqual([88, 91.5])
    expect(kit.some((n) => n.midi === 38)).toBe(false)
  })
  it('becomes a piece the Studio can load, for the whole orchestra', async () => {
    const c = await addMelody(ODE)
    const score = parseMidi(userPieceBytes(c.id)!)
    expect(c).toMatchObject({ title: 'My melody', timeSignature: '4/4', status: 'available' })
    expect(score.referenceBpm).toBeCloseTo(92, 0)
    expect(score.totalBeats).toBeGreaterThan(110)
    const used = new Set(score.notes.map((n) => n.instrument))
    for (const id of ['violins', 'violins2', 'violas', 'cellos', 'basses', 'flutes', 'oboes', 'clarinets', 'bassoons', 'horns', 'trumpets', 'trombones', 'tuba', 'timpani', 'cymbals', 'snareDrum', 'bassDrum']) expect(used).toContain(id)
    removeUserPiece(c.id)
    await expect(addMelody(line([60]))).rejects.toThrow(/at least three/)
  })
})
