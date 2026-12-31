import { quartersPerBeat } from '@/conducting/conductorBridge'
import { getComposition } from '@/library/compositions'
import type { SessionRecord } from './types'

/**
 * The written tempo in the same beats the hands gave, so the two can be compared. Older records only know quarter notes: a 4/4 piece
 * conducted in two had half as many beats.
 */
export function writtenBpm(r: SessionRecord): number {
  return r.writtenBpm ?? r.referenceBpm / quartersPerBeat(getComposition(r.compositionId)?.timeSignature ?? r.timeSignature, r.timeSignature)
}
