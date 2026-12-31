import { useEffect, useRef, useState } from 'react'
import { instrumentLabel, SAMPLE_SET_OF, type InstrumentId } from '@/audio/instruments'
import type { InstrumentPreview } from '@/audio/instrumentPreview'
import { isLite } from '@/lib/perf'
import { OPENING_BEATS, OPENING_PLAYERS, OPENING_SECONDS, openingNotes } from '@/stage/opening'
import { StageSvg } from './StageSvg'

/** A comfortable note for each desk, for a single click (sounding pitch). */
const ONE: Partial<Record<InstrumentId, number>> = { violins: 74, violins2: 69, violas: 60, cellos: 50, basses: 40, flutes: 79, oboes: 72, clarinets: 67, bassoons: 50, horns: 57, trumpets: 67, trombones: 53, tuba: 41, timpani: 45 }

/**
 * The orchestra on the front page. It takes its seats once and mimes the opening of Beethoven's Fifth; the button plays it for real,
 * and every desk plays a note when touched. The sound code and recordings are only fetched after a click.
 */
export function HeroStage() {
  const [lit, setLit] = useState<ReadonlySet<InstrumentId> | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle')
  const [said, setSaid] = useState('')
  const player = useRef<InstrumentPreview | null>(null)
  const here = useRef(true)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const clear = () => timers.current.splice(0).forEach(clearTimeout)
  const mime = (from: number) => {
    for (const b of OPENING_BEATS) {
      timers.current.push(setTimeout(() => setLit(OPENING_PLAYERS), (from + b.at) * 1000), setTimeout(() => setLit(null), (from + b.at + b.seconds * 0.7) * 1000))
    }
  }
  useEffect(() => {
    here.current = true
    if (!isLite() && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) mime(1.7)
    return () => {
      here.current = false
      clear()
      player.current?.close()
      player.current = null
    }
  }, [])
  const getPlayer = async () => {
    if (!player.current) {
      const { InstrumentPreview } = await import('@/audio/instrumentPreview')
      if (!here.current) throw new Error('left the page meanwhile') // nobody would ever close this one
      player.current ??= new InstrumentPreview()
    }
    return player.current
  }
  const guard = async (what: () => Promise<void>) => {
    clear()
    setLit(null)
    setStatus('loading')
    try {
      await what()
    } catch {
      setStatus('error')
    }
  }
  const opening = () =>
    guard(async () => {
      const p = await getPlayer()
      setSaid('')
      await p.playTogether(openingNotes())
      setStatus('playing')
      mime(0.08)
      timers.current.push(setTimeout(() => setStatus('idle'), OPENING_SECONDS * 1000 + 500))
    })
  const one = (id: InstrumentId) =>
    guard(async () => {
      const p = await getPlayer()
      await p.playTogether([{ id: SAMPLE_SET_OF[id] ?? id, midi: ONE[id] ?? 60, at: 0, seconds: 1.1 }])
      setSaid(instrumentLabel(id))
      setLit(new Set([id]))
      setStatus('idle')
      timers.current.push(setTimeout(() => setLit(null), 1200))
    })
  return (
    <div className="flex h-full flex-col justify-end">
      <div className="mb-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 lg:justify-end">
        <p role="status" className="text-sm text-ivory-dim">{status === 'loading' ? 'Fetching the players…' : status === 'error' ? 'The recordings could not be loaded. Check your connection and try again.' : said || 'Touch any desk to hear it.'}</p>
        <button type="button" className="btn btn-ghost" disabled={status === 'loading' || status === 'playing'} onClick={() => void opening()}>Hear Beethoven’s Fifth begin</button>
      </div>
      <StageSvg enter lit={lit} onPick={(id) => void one(id)} label="The orchestra, seen from above with the podium at the bottom. Choose a desk to hear it." />
    </div>
  )
}
