import { useState } from 'react'
import { useSelect } from '@/lib/store'
import type { ConductingSession } from '@/conducting/conductingSession'
import { LivingStage } from './LivingStage'
import { LoadingOrchestra } from './LoadingOrchestra'
import { ScoreView } from './ScoreView'
import { WishStrip } from './WishStrip'
import { useAudio, useGesture, useStudio } from './useConductingSession'

/** The big picture: the orchestra playing, or its score. In concert view it fills the screen. */
export function StagePanel({ session, concert, onConcert }: { session: ConductingSession; concert: boolean; onConcert: (on: boolean) => void }) {
  const [view, setView] = useState<'stage' | 'score'>('stage')
  return (
    <section aria-labelledby="stage-h" className={concert ? 'fixed inset-0 z-30 flex flex-col bg-ink-950 px-6 pb-24 pt-5' : 'flex flex-col'}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="stage-h" className="sr-only">{view === 'stage' ? 'Stage' : 'Piano roll'}</h2>
        {concert ? <ConcertTitle session={session} /> : (
          <div role="radiogroup" aria-label="Show" className="inline-flex overflow-hidden rounded-full bg-ink-700">
            {(['stage', 'score'] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)} className={`px-4 py-1.5 text-sm font-medium ${view === v ? 'bg-ivory text-ink-950' : 'hover:bg-ink-600'}`}>{v === 'stage' ? 'Stage' : 'Score'}</button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
        <PlayWishes session={session} />
        <button type="button" className="btn btn-ghost !py-1.5" onClick={() => onConcert(!concert)}>{concert ? 'Leave concert view' : 'Concert view'}</button>
        </div>
      </header>
      <WishStrip session={session} big={concert} />
      <div className={concert ? 'min-h-0 flex-1' : view === 'stage' ? 'mt-2 h-[min(54vw,clamp(13rem,calc(100vh-24rem),30rem))]' : 'mt-2 h-[clamp(13rem,calc(100vh-24rem),30rem)]'}>
        {view === 'stage' || concert ? <LivingStage session={session} /> : <ScoreView session={session} />}
      </div>
    </section>
  )
}

function PlayWishes({ session }: { session: ConductingSession }) {
  const idle = useSelect(session.wishes.store, (s) => s.phase === 'idle')
  const ready = useStudio(session, (s) => s.load === 'ready' && !s.encore && !s.starting)
  if (!idle) return null
  return <button type="button" className="btn btn-ghost !py-1.5" disabled={!ready} title="A game: the score asks for faster, softer, back in tempo. Get the orchestra there in time." onClick={() => void session.playWishes()}>Play a game</button>
}

/** What an audience wants to know, readable from the back of the room. */
function ConcertTitle({ session }: { session: ConductingSession }) {
  const c = useStudio(session, (s) => ({ title: s.composition?.title, composer: s.composition?.composer, ready: s.load === 'ready' && !s.starting, per: s.quartersPerBeat }))
  const a = useAudio(session, (x) => ({ on: x.transport === 'playing' || x.transport === 'paused', bpm: x.currentBpm === null ? null : Math.round(x.currentBpm / c.per), error: x.status === 'error' ? x.error : null }))
  const mark = useGesture(session, (g) => (g.dynamics.source === 'default' ? null : g.dynamics.mark))
  return (
    <div className="flex flex-1 flex-wrap items-center gap-x-8 gap-y-2">
      <div className="mr-auto min-w-0">
        <p className="wrap-any font-display text-3xl font-black" style={{ fontStretch: '120%' }}>{c.title}</p>
        <p className="mt-1 text-lg text-ivory-dim">{c.composer}</p>
      </div>
      {a.on ? (
        <p className="figure pr-6 text-3xl text-gold">{a.bpm} <span className="font-sans text-base font-medium text-ivory-dim">beats a minute{mark ? `, ${mark}` : ''}</span></p>
      ) : (
        <>
          {a.error && <p role="alert" className="max-w-md text-sm text-gold-soft">{a.error}</p>}
          <LoadingOrchestra session={session} className="w-60" />
          <button type="button" className="btn btn-gold !py-1.5" disabled={!c.ready} onClick={() => void session.start()}>Begin</button>
        </>
      )}
    </div>
  )
}
