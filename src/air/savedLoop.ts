import { INSTRUMENT_IDS, type InstrumentId } from '@/audio/instruments'
import { createPersistentStore } from '@/lib/store'
import { LOOP_SEC, MAX_LAYERS, type Layer, type LoopNote } from './loop'

const num = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && x >= lo && x <= hi
const isNote = (x: unknown): x is LoopNote => {
  const n = x as LoopNote | null
  return !!n && typeof n === 'object' && INSTRUMENT_IDS.includes(n.id as InstrumentId) && num(n.midi, 0, 127) && num(n.at, 0, LOOP_SEC) && num(n.seconds, 0, LOOP_SEC * 2) && num(n.level, 0, 1) && typeof n.hit === 'boolean'
}
/** Only what this version could have written is taken back; anything else is dropped. */
export function reviveLayers(raw: unknown): readonly Layer[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, MAX_LAYERS).flatMap((l: Partial<Layer> | null, i) => {
    if (!l || typeof l !== 'object' || typeof l.name !== 'string' || !Array.isArray(l.notes)) return []
    const notes = l.notes.filter(isNote).slice(0, 600)
    return notes.length ? [{ key: i + 1, name: l.name.slice(0, 60), notes }] : []
  })
}
/** The layers of the loop, kept on this computer. */
export const savedLoop = createPersistentStore<readonly Layer[]>('maestro.loop.v1', [], reviveLayers)
