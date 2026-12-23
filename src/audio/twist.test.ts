import { readdirSync, readFileSync } from 'node:fs'
import { parseMidi } from './midi'
import type { Score, ScoreNote } from './score'
import { applyTwist, findKey, swingBeat, TWISTS } from './twist'

const note = (midi: number, startBeat: number, durationBeats = 1, extra: Partial<ScoreNote> = {}): ScoreNote => ({ section: 'strings', instrument: 'violins', midi, startBeat, durationBeats, velocity: 0.6, trackId: 0, ...extra })
const score = (notes: ScoreNote[]): Score => ({ title: 't', notes, tempoMap: [{ beat: 0, bpm: 100 }, { beat: 6, bpm: 50 }], meters: [], tracks: [], totalBeats: Math.max(...notes.map((n) => n.startBeat + n.durationBeats)), referenceBpm: 100, beatsPerBar: 4 })
const tune = () => score([60, 62, 64, 65, 67, 64, 60, 67].map((m, i) => note(m, i)).concat(note(38, 0, 0.1, { kit: true, section: 'percussion', instrument: 'snareDrum' })))
const file = (f: string) => parseMidi(new Uint8Array(readFileSync(`public/midi/${f}`)), { title: f })

describe('twists', () => {
  it('finds the key of real pieces', () => {
    expect(findKey(file('beethoven-symphony-5-i.mid').notes)).toEqual({ tonic: 0, minor: true })
    expect(findKey(file('mozart-nachtmusik-i.mid').notes)).toEqual({ tonic: 7, minor: false })
    expect(findKey(file('vivaldi-spring-i.mid').notes)).toEqual({ tonic: 4, minor: false })
  })
  it('swaps major for minor', () => {
    const out = applyTwist(tune(), 'mood').notes.filter((n) => !n.kit).map((n) => n.midi)
    expect(out).toEqual([60, 62, 63, 65, 67, 63, 60, 67])
  })
  it('upside down: steps up become steps down and the major chord becomes minor', () => {
    const out = applyTwist(tune(), 'upside-down').notes.filter((n) => !n.kit).map((n) => n.midi)
    expect([out[0] % 12, out[2] % 12, out[4] % 12]).toEqual([7, 3, 0]) // do mi sol → sol mi♭ do
    for (let i = 1; i < 5; i++) expect(out[i]).toBeLessThan(out[i - 1])
  })
  it('backwards: the order is reversed, and so is the tempo map', () => {
    const s = applyTwist(tune(), 'backwards')
    expect(s.notes.filter((n) => !n.kit).map((n) => n.midi)).toEqual([67, 60, 64, 67, 65, 64, 62, 60])
    expect(s.tempoMap).toEqual([{ beat: 0, bpm: 50 }, { beat: 2, bpm: 100 }])
  })
  it('swing delays the off-beat only and keeps the order', () => {
    expect([0, 0.25, 0.5, 0.75, 1].map((b) => +swingBeat(b).toFixed(3))).toEqual([0, 0.333, 0.667, 0.833, 1])
  })
  it('musical chairs: nobody keeps their own instrument', () => {
    const s = file('beethoven-symphony-5-i.mid')
    const before = new Map(s.tracks.map((t) => [t.id, t.instruments]))
    for (const seed of [1, 2, 3]) for (const t of applyTwist(s, 'chairs', seed).tracks) if (t.section !== 'percussion' && t.instruments?.length === 1) expect(t.instruments).not.toEqual(before.get(t.id))
  })
  it('every twist of every piece is playable: sorted, positive lengths, sane pitches, original untouched', () => {
    for (const f of readdirSync('public/midi').filter((x) => x.endsWith('.mid'))) {
      const s = file(f)
      const copy = JSON.stringify(s.notes.slice(0, 50))
      for (const t of TWISTS) {
        const out = applyTwist(s, t.id, 3)
        let last = 0
        let bad = 0
        for (const n of out.notes) {
          if (n.startBeat < last - 1e-6 || n.durationBeats <= 0 || n.midi < 21 || n.midi > 108) bad++
          last = n.startBeat
        }
        expect(bad, `${f} ${t.id}`).toBe(0)
        expect(out.notes.length).toBeGreaterThan(s.notes.length * 0.4)
        if (t.id === 'tubas') expect(new Set(out.notes.filter((n) => n.section !== 'percussion').map((n) => n.instrument))).toEqual(new Set(['tuba']))
      }
      expect(JSON.stringify(s.notes.slice(0, 50))).toBe(copy)
    }
  })
})
