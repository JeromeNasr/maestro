import { readFileSync } from 'node:fs'
import { Midi } from '@tonejs/midi'
import { barAndBeat, barsOf, mainMeter } from './bars'
import { shapeExpression } from './expression'
import { parseMidi } from './midi'
import { applyTwist } from './twist'

const shipped = (id: string) => parseMidi(new Uint8Array(readFileSync(`public/midi/${id}.mid`)))
/** A file with the given meters (`[beat, numerator, denominator]`) and notes (`[beat, length, pitch?]`). */
function file(meters: [number, number, number][], notes: [number, number, number?][], tempos: [number, number][] = [[0, 100]]) {
  const m = new Midi()
  m.header.timeSignatures = meters.map(([b, n, d]) => ({ ticks: Math.round(b * 480), timeSignature: [n, d], measures: 0 }))
  m.header.tempos = tempos.map(([b, bpm]) => ({ ticks: Math.round(b * 480), bpm }))
  const t = m.addTrack()
  for (const [b, len, midi = 60] of notes) t.addNote({ midi, ticks: Math.round(b * 480), durationTicks: Math.round(len * 480), velocity: 0.6 })
  return new Uint8Array(m.toArray())
}
const quavers = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [i / 2, 0.5])

describe('bars', () => {
  it('finds the upbeat in the shipped classics: half a beat in “Spring”, half a bar in the Romance, none elsewhere', () => {
    const upbeats = Object.fromEntries(['aurora-etude', 'evening-minuet', 'parade-march', 'bach-brandenburg-1-i', 'beethoven-symphony-5-i', 'mozart-nachtmusik-i', 'mozart-nachtmusik-ii', 'vivaldi-spring-i'].map((id) => [id, shipped(id).upbeat]))
    expect(upbeats).toEqual({ 'aurora-etude': 0, 'evening-minuet': 0, 'parade-march': 0, 'bach-brandenburg-1-i': 0, 'beethoven-symphony-5-i': 0, 'mozart-nachtmusik-i': 0, 'mozart-nachtmusik-ii': 2, 'vivaldi-spring-i': 0.5 })
  })

  it('counts an upbeat as bar 0, as musicians do', () => {
    const bars = barsOf(shipped('vivaldi-spring-i'))
    expect(barAndBeat(bars, 0)).toEqual({ bar: 0, beat: 4 })
    expect(barAndBeat(bars, 0.5)).toEqual({ bar: 1, beat: 1 })
    expect(barAndBeat(bars, 5.6)).toEqual({ bar: 2, beat: 2 })
  })

  it('counts through changes of meter and in the beats of each meter', () => {
    const s = parseMidi(file([[0, 4, 4], [8, 3, 4], [14, 6, 8]], quavers(60)))
    const at = (b: number) => Object.values(barAndBeat(barsOf(s), b)).join('.')
    expect([0, 3, 4, 8, 11, 13.9, 14, 15.5, 17, 40].map(at)).toEqual(['1.1', '1.4', '2.1', '3.1', '4.1', '4.3', '5.1', '5.2', '6.1', '13.2'])
  })

  it('takes a short first bar, or a repeated meter mark after it, for an upbeat', () => {
    const a = parseMidi(file([[0, 1, 4], [1, 4, 4]], quavers(80)))
    expect([a.upbeat, a.beatsPerBar]).toEqual([1, 4])
    expect(barAndBeat(barsOf(a), 1)).toEqual({ bar: 1, beat: 1 })
    expect(parseMidi(file([[0, 3, 4], [2, 3, 4]], quavers(80))).upbeat).toBe(2)
    expect(parseMidi(file([[0, 4, 4], [8, 4, 4]], quavers(80))).upbeat).toBe(0) // the same meter said again on a bar line: nothing
  })

  it('the meter in force for most of the piece is the one to conduct', () => {
    const s = parseMidi(file([[0, 4, 4], [8, 3, 4]], quavers(120)))
    expect(mainMeter(s)).toMatchObject({ numerator: 3, denominator: 4 })
    expect(s.beatsPerBar).toBe(3)
  })

  it('notes played freely, or too few of them, never move the bar lines', () => {
    expect(parseMidi(file([[0, 4, 4]], [[0, 0.5], [0.5, 3]])).upbeat).toBe(0)
    expect(parseMidi(file([[0, 4, 4]], Array.from({ length: 60 }, (_, i) => [i * 1.013 + 0.17, 0.9]))).upbeat).toBe(0)
  })

  it('damaged meters and tempo marks are left out instead of hanging or silencing the music', () => {
    const s = parseMidi(file([[0, 4, 4]], quavers(40)))
    const broken = { ...s, meters: [{ beat: 0, numerator: 0, denominator: 4 }] }
    expect(barsOf(broken).length).toBeLessThan(200)
    const m = file([[0, 0, 4], [4, 4, 4]], quavers(40), [[0, 100], [4, 0.0001], [8, 9_000_000]])
    const p = parseMidi(m)
    expect(p.tempoMap.every((t) => t.bpm >= 10 && t.bpm <= 600)).toBe(true)
    expect(p.meters.every((x) => x.numerator > 0)).toBe(true)
  })

  it('leans on the real first beat of the bar, and never on the upbeat', () => {
    const s = parseMidi(file([[0, 1, 4], [1, 4, 4]], quavers(130)))
    const v = new Map(shapeExpression(s, 'natural').notes.map((n) => [n.startBeat, n.velocity]))
    for (const bar of [1, 5, 9, 25]) {
      expect(v.get(bar)!, `bar line at ${bar}`).toBeGreaterThan(v.get(bar + 0.5)! + 0.02)
      expect(v.get(bar)!, `bar line at ${bar}`).toBeGreaterThan(v.get(bar - 0.5)! + 0.02)
    }
    expect(v.get(0)!).toBeLessThan(v.get(1)!)
  })

  it('broadens the last bar of the piece even when it does not end a phrase', () => {
    const s = parseMidi(file([[0, 4, 4]], quavers(88))) // eleven bars
    const e = shapeExpression(s, 'natural')
    const at = (b: number) => e.tempoMap.filter((t) => t.beat <= b).at(-1)!.bpm
    expect(at(39)).toBeCloseTo(100, 1)
    expect(at(43.5)).toBeLessThan(90)
  })

  it('backwards, the bars turn round with the music', () => {
    const s = parseMidi(file([[0, 1, 4], [1, 4, 4], [33, 3, 4]], quavers(114)))
    const b = applyTwist(s, 'backwards')
    const starts = barsOf(b).map((x) => x.start)
    // 24 beats in three, then eight bars in four, then what was the upbeat
    expect(starts.slice(0, 3)).toEqual([0, 3, 6])
    expect(starts.slice(8, 11)).toEqual([24, 28, 32])
    expect(b.notes[0].startBeat).toBe(0)
  })
})

describe('very large files', () => {
  it('can be read, so the person is told how many notes there are', () => {
    const s = parseMidi(file([[0, 4, 4]], Array.from({ length: 130_000 }, (_, i) => [i / 8, 0.1])))
    expect(s.notes).toHaveLength(130_000)
  }, 20_000)
})
