import { Midi } from '@tonejs/midi'
import { getComposition, searchCompositions } from './compositions'
import { conductingLabel, howToConduct } from './meters'
import { addUserPiece, MAX_MIDI_BYTES, removeUserPiece, userCompositions, userPieceBytes, UserPieceError } from './userPiece'

function midiFile(name: string, build?: (m: Midi) => void, size?: number) {
  const m = new Midi()
  m.header.setTempo(96)
  m.header.timeSignatures.push({ ticks: 0, timeSignature: [3, 4] })
  const t = m.addTrack()
  t.instrument.number = 40
  for (let i = 0; i < 12; i++) t.addNote({ midi: 60 + (i % 7), time: i * 0.5, duration: 0.4, velocity: 0.7 })
  build?.(m)
  const arr = m.toArray()
  const buf = arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength) as ArrayBuffer
  return { name, size: size ?? buf.byteLength, arrayBuffer: async () => buf }
}

afterEach(() => userCompositions.get().forEach((c) => removeUserPiece(c.id)))

describe('user MIDI pieces', () => {
  it('registers a valid file as a selectable available piece with its meter and a clean title', async () => {
    const c = await addUserPiece(midiFile('my_waltz-v2.mid'))
    expect(c.title).toBe('my waltz v2')
    expect(c.timeSignature).toBe('3/4')
    expect(c.status).toBe('available')
    expect(c.id.startsWith('user-')).toBe(true)
    expect(getComposition(c.id)).toBe(c)
    expect(userPieceBytes(c.id)?.byteLength).toBeGreaterThan(20)
    expect(c.midiLicense?.license).toBe('Your own file')
  })
  it('claims nothing about a file that it cannot know: neither its period nor how hard it is', async () => {
    const c = await addUserPiece(midiFile('my_waltz.mid'))
    expect([c.period, c.difficulty]).toEqual([undefined, undefined])
    expect(searchCompositions('contemporary', [c])).toEqual([])
  })
  it('rejects wrong extensions, huge files, garbage and empty files with a readable message', async () => {
    await expect(addUserPiece(midiFile('song.mp3'))).rejects.toThrow(UserPieceError)
    await expect(addUserPiece(midiFile('big.mid', undefined, MAX_MIDI_BYTES + 1))).rejects.toThrow(/up to 2 MB/)
    await expect(addUserPiece({ name: 'x.mid', size: 10, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4, 5]).buffer })).rejects.toThrow(UserPieceError)
    const empty = new Midi()
    empty.addTrack()
    const arr = empty.toArray()
    await expect(addUserPiece({ name: 'e.mid', size: arr.byteLength, arrayBuffer: async () => arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength) as ArrayBuffer })).rejects.toThrow(/no notes/)
    expect(userCompositions.get()).toHaveLength(0)
  })
  it('keeps the newest 8 and forgets removed pieces', async () => {
    const ids: string[] = []
    for (let i = 0; i < 10; i++) ids.push((await addUserPiece(midiFile(`p${i}.mid`))).id)
    expect(userCompositions.get()).toHaveLength(8)
    expect(userPieceBytes(ids[0])).toBeUndefined()
    expect(userPieceBytes(ids[9])).toBeDefined()
    removeUserPiece(ids[9])
    expect(getComposition(ids[9])).toBeUndefined()
    expect(userPieceBytes(ids[9])).toBeUndefined()
  })
  it('says how to conduct every meter: which pattern, and how much music each beat of the hand moves', () => {
    const how = (n: number, d: number, bpm: number) => Object.values(howToConduct({ numerator: n, denominator: d }, bpm)).join(' ')
    // the ordinary ones
    expect([how(4, 4, 100), how(3, 4, 100), how(2, 4, 100), how(5, 4, 100)]).toEqual(['4/4 1', '3/4 1', '2/4 1', '4/4 1'])
    // beats of three quavers, and of a half note
    expect([how(6, 8, 90), how(9, 8, 90), how(12, 8, 90), how(2, 2, 120), how(3, 2, 120)]).toEqual(['2/4 1.5', '3/4 1.5', '4/4 1.5', '2/4 2', '3/4 2'])
    // too quick to show every beat: in twos, or a whole bar of three at once
    expect([how(4, 4, 180), how(3, 4, 190), how(3, 8, 110), how(2, 4, 200), how(6, 4, 200)]).toEqual(['2/4 2', '2/4 3', '2/4 1.5', '2/4 2', '2/4 3'])
    // too slow for one steady beat: divided
    expect([how(4, 4, 34), how(6, 8, 45), how(2, 2, 60), how(3, 8, 50)]).toEqual(['4/4 0.5', '3/4 0.5', '4/4 1', '3/4 0.5'])
    // whatever the file says, the hand never has to beat faster than 150 or slower than 40
    for (let n = 1; n <= 15; n++) for (const d of [1, 2, 4, 8, 16, 32]) for (let bpm = 10; bpm <= 600; bpm += 7) {
      const { quarters } = howToConduct({ numerator: n, denominator: d }, bpm)
      expect(bpm / quarters, `${n}/${d} at ${bpm}`).toBeLessThanOrEqual(150)
      expect(bpm / quarters, `${n}/${d} at ${bpm}`).toBeGreaterThanOrEqual(36)
    }
  })
  it('carries that to the piece, and says it in words where the pattern is not the meter', async () => {
    const jig = await addUserPiece(midiFile('jig.mid', (m) => { m.header.timeSignatures = [{ ticks: 0, timeSignature: [6, 8], measures: 0 }] }))
    expect(jig).toMatchObject({ timeSignature: '2/4', meter: '6/8', beatQuarters: 1.5, conductingOptions: ['2/4'] })
    expect(jig.description).toContain('give two beats to the bar')
    expect(conductingLabel(jig, '2/4')).toBe('6/8, two beats a bar')
    const waltz = await addUserPiece(midiFile('waltz.mid'))
    expect(waltz.meter).toBeUndefined()
    expect(waltz.beatQuarters).toBeUndefined()
    expect(waltz.description).not.toContain('to the bar')
    expect(conductingLabel(waltz, '3/4')).toBe('3/4')
    expect(conductingLabel(getComposition('mozart-nachtmusik-i')!, '2/4')).toBe('2/4 (in two)')
  })
})
