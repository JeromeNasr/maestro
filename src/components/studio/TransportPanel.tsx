import { useEffect, useRef } from 'react'
import { formatSeconds } from '@/analytics/metrics'
import { expressionMode } from '@/audio/expression'
import type { ConductingSession } from '@/conducting/conductingSession'
import { useStore } from '@/lib/store'
import { Audience } from './Audience'
import { useAudio, useStudio } from './useConductingSession'

const STATUS_TEXT = {
  uninitialized: 'Sound starts when you press Start.',
  initializing: 'Starting audio…',
  ready: '',
  error: '',
} as const

export function TransportPanel({ session, all = true }: { session: ConductingSession; all?: boolean }) {
  const expressive = useStore(expressionMode)
  const a = useAudio(session, (x) => ({ transport: x.transport, status: x.status, error: x.error, backend: x.backend, late: x.lateNotes, atReference: x.targetBpm === (x.loaded?.referenceBpm ?? null) }))
  const samples = useAudio(session, (x) => x.samples)
  const st = useStudio(session, (s) => ({ load: s.load, loadError: s.loadError, follow: s.tempoMode === 'follow', encoreSec: s.encoreSec, encore: s.encore }))
  const { transport, status } = a
  const idle = transport === 'stopped' || transport === 'finished'
  const canStart = st.load === 'ready' && idle && status !== 'initializing' && samples.state !== 'loading'
  const facts = [a.backend?.sampleRate ? `${(a.backend.sampleRate / 1000).toFixed(1)} kHz` : '', a.backend?.baseLatencySec !== undefined ? `${Math.round(a.backend.baseLatencySec * 1000)} ms latency` : ''].filter(Boolean).join(', ')

  return (
    <section className="panel p-4" aria-labelledby="tr-h">
      <h2 id="tr-h" className="sr-only">Playback</h2>
      <div className="flex flex-wrap items-center gap-2">
        {transport === 'playing' ? (
          <button className="btn btn-gold min-w-[7rem]" onClick={() => session.pause()}>Pause</button>
        ) : transport === 'paused' ? (
          <button className="btn btn-gold min-w-[7rem]" onClick={() => session.resume()}>Resume</button>
        ) : (
          <button className="btn btn-gold min-w-[7rem]" disabled={!canStart} onClick={() => void session.start()}>{transport === 'finished' ? 'Play again' : 'Start'}</button>
        )}
        <button className="btn btn-ghost" disabled={idle} onClick={() => session.stop()}>Stop</button>
        {all && status !== 'ready' && <button className="btn btn-ghost" disabled={status === 'initializing'} title="Lets a hand cue start the music later" onClick={() => void session.enableAudio()}>Enable audio</button>}
        {st.encoreSec !== null && <button className="btn btn-ghost" disabled={!canStart} title="The orchestra repeats your last performance, with every change of speed and loudness you gave" onClick={() => void session.playEncore()}>Encore: hear yourself conduct</button>}
        {all && <button className="btn btn-ghost ml-auto" disabled={transport === 'stopped' && a.atReference && st.follow} onClick={() => session.reset()} title="Stop, and return tempo, mix and conducting state to their defaults">Reset</button>}
      </div>
      <Position session={session} />

      {st.encore && <p role="status" className="mt-3 text-sm font-medium text-gold" data-testid="encore-status">Encore. This is your last performance, played as you conducted it. Your hands are not changing anything now.</p>}
      {samples.state === 'loading' && (
        <div role="status" className="mt-3 text-sm text-ivory-dim" data-testid="samples-loading">
          Loading the orchestra{samples.current ? `: ${samples.current}` : '…'}
          {samples.total > 0 && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-600" role="progressbar" aria-label="Loading orchestral samples" aria-valuemin={0} aria-valuemax={samples.total} aria-valuenow={samples.loaded}>
              <div className="bar h-full w-full bg-gold" style={{ transform: `scaleX(${samples.loaded / samples.total})` }} />
            </div>
          )}
        </div>
      )}
      {status === 'error' && a.error && <p role="alert" className="mt-3 text-sm text-gold-soft">{a.error}</p>}
      {a.late > 0 && <p role="status" className="mt-3 text-sm text-gold-soft" data-testid="late-notes">{a.late} note{a.late === 1 ? ' was' : 's were'} skipped because the browser was too busy. Close other tabs, or choose Lite at the bottom of this page.</p>}
      {st.load === 'loading' && <p role="status" className="mt-3 text-sm text-ivory-dim">Loading the score…</p>}
      {st.load === 'error' && <p role="alert" className="mt-3 text-sm text-gold-soft">{st.loadError}</p>}

      {/* the sound source stays in the short view when it is not the recorded orchestra: nobody should have to look for that */}
      <div className={all || a.backend?.fallbackReason ? 'mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 text-sm text-ivory-dim' : 'sr-only'}>
        {all && <label className="flex items-center gap-2" title="Phrases swell and ease, bars lean on beat 1, and each phrase broadens slightly at its end. Takes effect at the next start.">
          <input type="checkbox" checked={expressive === 'natural'} onChange={(e) => session.setExpression(e.target.checked ? 'natural' : 'off')} />
          Expressive playback
        </label>}
        <Audience session={session} controls={all} />
        <p>
          <span data-testid="audio-status" className={status === 'error' ? 'text-gold-soft' : ''}>{status === 'ready' ? `Audio running${facts ? `, ${facts}` : ''}` : status === 'error' ? 'Audio problem' : STATUS_TEXT[status]}</span>
          {status === 'ready' && a.backend && (
            <span className={a.backend.fallbackReason ? 'text-gold-soft' : ''} data-testid="sound-source" data-kind={a.backend.kind}>
              {'. '}{a.backend.fallbackReason ? `Synthesised fallback: ${a.backend.fallbackReason}` : a.backend.kind === 'sampled' ? `Recorded orchestra (${a.backend.detail ?? 'samples'})` : 'Synthesised orchestra'}
            </span>
          )}
        </p>
      </div>
    </section>
  )
}

function Position({ session }: { session: ConductingSession }) {
  const p = useAudio(session, (a) => ({ bar: a.bar, beat: a.beatInBar, sec: Math.floor(a.elapsedSec), total: a.loaded?.nominalSec ?? null, pct: Math.round(a.progress * 100) }))
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const show = () => {
      if (bar.current) bar.current.style.transform = `scaleX(${session.audioSnapshot.progress.toFixed(3)})`
    }
    show()
    return session.audioStore.subscribe(show)
  }, [session])
  return (
    <div className="mt-4 flex items-center gap-4 text-sm tabular-nums text-ivory-dim" data-testid="position" data-bar={p.bar} data-beat={p.beat}>
      <span className="w-28 shrink-0">{p.total === null ? '' : `Bar ${p.bar}, beat ${p.beat}`}</span>
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-600" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.pct} aria-label="Progress through the piece">
        <div ref={bar} className="bar h-full w-full bg-gold" style={{ transform: 'scaleX(0)' }} />
      </div>
      <span className="shrink-0 text-right">{p.total === null ? '' : `${formatSeconds(p.sec)} of about ${formatSeconds(p.total)}`}</span>
    </div>
  )
}
