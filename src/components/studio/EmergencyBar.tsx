import { useEffect } from 'react'
import type { ConductingSession } from '@/conducting/conductingSession'
import { freeKey, takeKey } from '@/lib/keys'
import { useAudio } from './useConductingSession'

/**
 * Always-visible pause/resume and stop while a piece is playing or paused (fixed to the bottom of the screen, so it is
 * reachable while standing back from the laptop). Also binds Space (pause/resume) and Esc (stop). A control reached with the
 * Tab key keeps its own Space (see lib/keys.ts).
 */
export function EmergencyBar({ session }: { session: ConductingSession }) {
  const transport = useAudio(session, (a) => a.transport)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') session.stop()
      else if (e.key === ' ' && (session.transport === 'playing' || session.transport === 'paused') && freeKey(e)) {
        takeKey(e)
        if (session.transport === 'playing') session.pause()
        else session.resume()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session])

  if (transport !== 'playing' && transport !== 'paused') return null
  const key = 'ml-1 font-sans text-xs font-medium'
  return (
    <div role="region" aria-label="Emergency controls" className="fixed inset-x-0 bottom-0 z-50 bg-ink-900">
      <div className="mx-auto flex max-w-3xl items-center justify-center gap-3 px-4 py-3">
        {transport === 'playing' ? (
          <button className="btn btn-gold min-w-[9rem] !py-3" onClick={() => session.pause()}>Pause <kbd className={key}>Space</kbd></button>
        ) : (
          <button className="btn btn-gold min-w-[9rem] !py-3" onClick={() => session.resume()}>Resume <kbd className={key}>Space</kbd></button>
        )}
        <button className="btn btn-ghost min-w-[9rem] !py-3" onClick={() => session.stop()}>Stop <kbd className={key}>Esc</kbd></button>
      </div>
    </div>
  )
}
