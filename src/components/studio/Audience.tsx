import { useEffect, useRef, useState } from 'react'
import { InstrumentPreview } from '@/audio/instrumentPreview'
import type { InstrumentId } from '@/audio/instruments'
import type { ConductingSession } from '@/conducting/conductingSession'
import { createPersistentStore, useStore } from '@/lib/store'
import { useAudio } from './useConductingSession'

const applauseOn = createPersistentStore<boolean>('maestro.applause.v1', true, (raw) => raw !== false)

/** What really happens before a concert: the oboe gives La, the others join on their open strings. */
const TUNING: { id: InstrumentId; midi: number; at: number; seconds: number }[] = [
  { id: 'oboes', midi: 69, at: 0, seconds: 5 },
  { id: 'violins', midi: 69, at: 1.7, seconds: 2.4 }, { id: 'violas', midi: 57, at: 2, seconds: 2.6 }, { id: 'cellos', midi: 45, at: 2.3, seconds: 2.6 },
  { id: 'violins', midi: 76, at: 3.6, seconds: 1.8 }, { id: 'violas', midi: 50, at: 3.9, seconds: 1.7 }, { id: 'cellos', midi: 38, at: 4.2, seconds: 1.6 },
  { id: 'violins', midi: 62, at: 4.8, seconds: 1.3 },
]
const TUNING_MS = 6600

/** The room: an orchestra that can tune, and people who clap when a piece has been played to its end. Starting, or Esc, hushes both. */
export function Audience({ session, controls = true }: { session: ConductingSession; /** Without them people still clap. */ controls?: boolean }) {
  const on = useStore(applauseOn)
  const transport = useAudio(session, (a) => a.transport)
  const busy = useAudio(session, (a) => a.samples.state === 'loading' || a.status === 'initializing')
  const [tuning, setTuning] = useState<'off' | 'loading' | 'on' | 'failed'>('off')
  const tuner = useRef<InstrumentPreview | null>(null)
  const claps = useRef<AudioContext | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hush = () => {
    if (timer.current) clearTimeout(timer.current)
    tuner.current?.close()
    tuner.current = null
    void claps.current?.close().catch(() => undefined)
    claps.current = null
    setTuning((t) => (t === 'failed' ? t : 'off'))
  }
  useEffect(() => {
    let gone = false
    let before = session.audioSnapshot.transport
    const clap = () => void import('@/audio/applause').then(({ renderApplause }) => {
      if (gone || session.audioSnapshot.transport !== 'finished') return
      hush()
      const ctx = (claps.current = new AudioContext())
      const buffer = ctx.createBuffer(2, 24_000 * 7, 24_000)
      renderApplause(24_000, 7, 45).forEach((ch, i) => buffer.copyToChannel(ch, i))
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(ctx.destination)
      src.onended = () => {
        if (claps.current === ctx) hush()
      }
      src.start(ctx.currentTime + 0.5)
    })
    const off = session.audioStore.subscribe(() => {
      const now = session.audioSnapshot.transport
      if (now === before) return
      before = now
      if (now === 'playing') hush()
      else if (now === 'finished' && applauseOn.get() && typeof AudioContext !== 'undefined') clap()
    })
    return () => {
      gone = true
      off()
    }
  }, [session])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hush()
    }
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('keydown', esc)
      hush()
    }
  }, [])
  const tune = async () => {
    hush()
    setTuning('loading')
    const p = (tuner.current = new InstrumentPreview())
    try {
      await p.playTogether(TUNING)
      if (tuner.current !== p) return
      setTuning('on')
      timer.current = setTimeout(hush, TUNING_MS)
    } catch {
      if (tuner.current !== p) return
      hush()
      setTuning('failed')
    }
  }
  if (!controls) return null
  const idle = transport === 'stopped' || transport === 'finished'
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <label className="flex items-center gap-2" title="Heard when a piece is played to its very end. Computed, not a recording.">
        <input type="checkbox" checked={on} onChange={(e) => { applauseOn.set(e.target.checked); if (!e.target.checked) hush() }} />
        Applause at the end
      </label>
      <button type="button" className="textlink disabled:opacity-50" disabled={!idle || busy || tuning === 'loading'} onClick={() => (tuning === 'on' ? hush() : void tune())}>
        {tuning === 'loading' ? 'Fetching the players…' : tuning === 'on' ? 'Stop tuning' : 'Tune the orchestra'}
      </button>
      {tuning === 'failed' && <span role="alert">The recordings could not be loaded.</span>}
    </div>
  )
}
