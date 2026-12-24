import { Midi } from '@tonejs/midi'
import { getComposition } from './compositions'
import { addUserPiece, conductingFor, MAX_MIDI_BYTES, removeUserPiece, userCompositions, userPieceBytes, UserPieceError } from './userPiece'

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
  it('maps written meters to a conducting pattern', () => {
    expect([conductingFor(4, 4), conductingFor(3, 4), conductingFor(2, 4), conductingFor(6, 8), conductingFor(9, 8), conductingFor(12, 8), conductingFor(5, 4)]).toEqual(['4/4', '3/4', '2/4', '2/4', '3/4', '4/4', '4/4'])
  })
})
