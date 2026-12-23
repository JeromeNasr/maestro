import type { ReactNode } from 'react'
import { createPersistentStore, useStore } from '@/lib/store'

/** Everything beyond the stage, the camera and Start. Closed at first; the choice is remembered. */
export const allControls = createPersistentStore<boolean>('maestro.controls.v1', false, (raw) => raw === true)

export function MoreControls({ children }: { children?: ReactNode }) {
  const open = useStore(allControls)
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1">
      <button type="button" className="btn btn-ghost" aria-expanded={open} onClick={() => allControls.set(!open)}>{open ? 'Fewer controls' : 'More controls'}</button>
      {!open && <p className="text-sm text-ivory-dim">Mixer, twists, practice goals, baton, and tapping the beat without a camera.</p>}
      {children}
    </div>
  )
}
