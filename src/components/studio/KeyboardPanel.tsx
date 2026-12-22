import { useEffect } from 'react'
import type { ConductingSession } from '@/conducting/conductingSession'
import { useStore } from '@/lib/store'
import { useAudio } from './useConductingSession'

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

/** T taps the beat and the up/down arrows set the loudness, whether or not the panel below is open. */
export function useKeyboardConducting(session: ConductingSession) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      if (e.key === 't' || e.key === 'T') session.tapBeat()
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && session.transport === 'playing') {
        // while nothing plays the arrows scroll the page as usual
        e.preventDefault()
        session.setManualDynamics(session.audioSnapshot.dynamicsLevel + (e.key === 'ArrowUp' ? 0.08 : -0.08))
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [session])
}

/** Conduct without a camera: tap the beat (button or T) and set loudness with the slider or the arrow keys. */
export function KeyboardPanel({ session }: { session: ConductingSession }) {
  const level = useAudio(session, (a) => Math.round(a.dynamicsLevel * 100) / 100)
  const { bpm } = useStore(session.taps)
  return (
    <div className="text-sm text-ivory-dim">
      <p>Tap in time with the music you want to hear. After three taps the tempo follows you. The keys T, ↑ and ↓ work even when this is closed.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => session.tapBeat()} className="btn btn-gold !px-6 !py-3" aria-keyshortcuts="T">Tap beat</button>
        <span className="figure text-2xl text-ivory" data-testid="tap-bpm" role="status">{bpm === null ? <span className="font-sans text-sm font-normal text-ivory-dim">Tap three times to set the tempo</span> : `${Math.round(bpm)} BPM`}</span>
      </div>
      <label className="mt-4 flex items-center gap-3">
        Loudness
        <input type="range" min={0} max={1} step={0.01} value={level} onChange={(e) => session.setManualDynamics(Number(e.target.value))} aria-label="Loudness" aria-keyshortcuts="ArrowUp ArrowDown" className="min-w-0 flex-1" />
      </label>
    </div>
  )
}
