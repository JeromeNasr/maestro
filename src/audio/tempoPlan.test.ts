import { readdirSync, readFileSync } from 'node:fs'
import { shapeExpression } from './expression'
import { parseMidi } from './midi'
import { tempoAt, tempoPlan } from './tempoPlan'

const plan = (tempoMap: [number, number][], totalBeats = 100) => tempoPlan({ tempoMap: tempoMap.map(([beat, bpm]) => ({ beat, bpm })), totalBeats, referenceBpm: 100 })

describe('tempoPlan', () => {
  it('finds one passage in every shipped piece, so the composer’s ritardando and the phrase endings bend a conductor’s tempo exactly as written', () => {
    for (const f of readdirSync('public/midi').filter((x) => x.endsWith('.mid'))) {
      const score = shapeExpression(parseMidi(new Uint8Array(readFileSync(`public/midi/${f}`))), 'natural')
      const places = tempoPlan(score)
      expect(places.length, f).toBeGreaterThan(20)
      for (const p of places) {
        expect(p.level, `${f} at ${p.beat}`).toBeCloseTo(score.referenceBpm, 2)
        expect(p.bend, `${f} at ${p.beat}`).toBeCloseTo(p.written / score.referenceBpm, 4)
      }
    }
  })
  it('gives each part of a piece its own level, from its very first beat', () => {
    const p = plan([[0, 60], [32, 132], [64, 60]])
    expect([0, 31.9, 32, 63.9, 64, 99].map((b) => tempoAt(p, b).level)).toEqual([60, 60, 132, 132, 60, 60])
    expect(p.every((x) => x.bend === 1)).toBe(true)
  })
  it('follows a long accelerando instead of holding on to where it started', () => {
    const p = plan(Array.from({ length: 80 }, (_, i) => [i, 60 + i]))
    for (const x of p.slice(0, 70)) expect(Math.abs(x.bend - 1)).toBeLessThan(0.16)
  })
  it('a slow last passage is a passage; a short slow close is a slowing-down', () => {
    expect(tempoAt(plan([[0, 120], [88, 50]]), 95)).toMatchObject({ level: 50, bend: 1 })
    expect(tempoAt(plan([[0, 120], [96, 50]]), 98)).toMatchObject({ level: 120, bend: 0.65 })
  })
  it('copes with no marks, marks on the same beat, a late first mark and a piece of one note', () => {
    expect(plan([])).toEqual([{ beat: 0, written: 100, level: 100, bend: 1 }])
    expect(plan([[0, 90], [0, 80]])).toEqual([{ beat: 0, written: 80, level: 80, bend: 1 }])
    expect(plan([[3, 70]])).toEqual([{ beat: 0, written: 70, level: 70, bend: 1 }])
    expect(plan([[0, 90]], 0.25)[0].bend).toBe(1)
  })
})
