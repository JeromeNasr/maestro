import type { TwistId } from '@/audio/twist'
import { createPersistentStore, createStore } from '@/lib/store'
import { COMPOSITIONS, DEFAULT_COMPOSITION_ID, getComposition } from './compositions'

const DEFAULT_ID = getComposition(DEFAULT_COMPOSITION_ID)?.status === 'available' ? DEFAULT_COMPOSITION_ID : (COMPOSITIONS.find((c) => c.status === 'available')?.id ?? '')

/** Selected composition id, persisted. Only 'available' compositions can be selected. */
export const selectedCompositionId = createPersistentStore<string>('maestro.selectedComposition.v1', DEFAULT_ID, (raw) => {
  const c = typeof raw === 'string' ? getComposition(raw) : undefined
  return c && c.status === 'available' ? c.id : DEFAULT_ID
})

/** A twist chosen on another page; the Studio takes it once, on arrival. */
export const arrivalTwist = createStore<TwistId>('none')

export function selectComposition(id: string): boolean {
  const c = getComposition(id)
  if (!c || c.status !== 'available') return false
  selectedCompositionId.set(id)
  return true
}
