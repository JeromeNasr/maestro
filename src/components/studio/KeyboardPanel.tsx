import { useEffect, useRef, useState } from 'react'
import type { ConductingSession } from '@/conducting/conductingSession'
import { useAudio } from './useConductingSession'

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

/** Conduct without a camera: tap the beat (button or T) and set loudness with the slider or the arrow keys. */
export function KeyboardPanel({ session }: { session: ConductingSession }) {
  const audio = useAudio(session)
  const [bpm, setBpm] = useState<number | null>(null)
  const [pulse, setPulse] = useState(0)
  const level = useRef(audio.dynamicsLevel)
  useEffect(() => {
    level.current = audio.dynamicsLevel
  }, [audio.dynamicsLevel])
  const tap = () => {
    setBpm(session.tapBeat())
    setPulse((p) => p + 1)
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      if (e.key === 't' || e.key === 'T') {
        setBpm(session.tapBeat())
        setPulse((p) => p + 1)
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        session.setManualDynamics(level.current + (e.key === 'ArrowUp' ? 0.08 : -0.08))
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [session])
  return (
    <section className="panel p-4" aria-labelledby="kb-h">
      <h2 id="kb-h" className="font-sans text-sm font-medium tracking-wide">No camera? Keyboard &amp; mouse</h2>
      <p className="mt-2 text-xs text-ivory-mute">Tap the beat in time with the music you want to hear. After three taps the tempo follows you. Also for anyone who cannot use hand tracking.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" key={pulse} onClick={tap} className="btn btn-gold !px-6 !py-3 active:scale-95" aria-keyshortcuts="T">Tap beat <kbd className="ml-1 rounded-sm border border-ink-950/30 px-1 text-[10px]">T</kbd></button>
        <span className="text-sm tabular-nums text-ivory-dim" data-testid="tap-bpm" role="status">{bpm === null ? 'Tap three times to set the tempo' : `${Math.round(bpm)} BPM`}</span>
      </div>
      <label className="mt-4 flex items-center gap-3 text-xs text-ivory-mute">
        Loudness
        <input type="range" min={0} max={1} step={0.01} value={audio.dynamicsLevel} onChange={(e) => session.setManualDynamics(Number(e.target.value))} aria-label="Loudness" aria-keyshortcuts="ArrowUp ArrowDown" className="min-w-0 flex-1 accent-gold" />
        <span className="w-24 text-right text-ivory-dim">softer ↓ / louder ↑</span>
      </label>
    </section>
  )
}
