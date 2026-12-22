import { useEffect, useRef, useState } from 'react'
import { Celebrate } from '@/components/fx/Celebrate'
import type { ConductingSession } from '@/conducting/conductingSession'
import { bestWishes, HOLD_SEC, MAX_POINTS, WISHES } from '@/conducting/wishes'
import { useSelect, useStore } from '@/lib/store'

/** The composer's wish, big enough to read from where a conductor stands. */
export function WishStrip({ session, big = false }: { session: ConductingSession; big?: boolean }) {
  const g = useSelect(session.wishes.store, (s) => ({ ...s, leftSec: Math.ceil(s.leftSec), held: Math.round(s.held * 20) / 20 }))
  const best = useStore(bestWishes)
  const [cheered, setCheered] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (g.phase === 'done') card.current?.scrollIntoView?.({ block: 'nearest' }) // the summary of the performance pushes it down
  }, [g.phase])
  if (g.phase === 'idle') return null
  const last = g.results.at(-1)
  if (g.phase === 'done') {
    const of = g.results.length * MAX_POINTS
    return (
      <div ref={card} className="mt-3 scroll-mb-28 rounded-md bg-ivory p-5 text-ink-950" data-testid="wish-result" role="status">
        <Celebrate show={!cheered && g.results.length === WISHES && g.score >= of * 0.7} onDone={() => setCheered(true)} />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="figure text-5xl">{g.score} <span className="text-2xl">of {of}</span></p>
            <p className="mt-2 text-sm">
              {g.results.length < WISHES ? `The music stopped after ${g.results.length} of ${WISHES} wishes, so this score is not kept.` : g.demo ? 'The virtual conductor took part, so this score is not kept.' : g.record ? 'Your best so far on this device.' : `Your best on this device is ${best}.`}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-gold" onClick={() => { setCheered(false); void session.playWishes() }}>Play again</button>
            <button type="button" className="btn bg-ink-950/10 hover:bg-ink-950/20" onClick={() => session.wishes.close()}>Close the game</button>
          </div>
        </div>
        <ol className="mt-4 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          {g.results.map((r, i) => <li key={i} className="flex justify-between gap-3 border-b border-ink-950/15 py-1"><span><i>{r.term}</i>{r.sec === null ? ', not reached' : `, in ${r.sec.toFixed(1)} s`}</span><b className="tabular-nums">{r.points}</b></li>)}
        </ol>
      </div>
    )
  }
  return (
    <div className="mt-3 rounded-md bg-ivory p-4 text-ink-950" data-testid="wish">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div role="status" className="min-w-0">
          <p className={`font-display font-black ${big ? 'text-4xl sm:text-6xl' : 'text-3xl sm:text-4xl'}`} style={{ fontStretch: '115%' }}>{g.wish ? g.wish.term : last ? (last.sec === null ? 'Not this time' : `Yes! ${last.points} points`) : 'Find your beat'}</p>
          <p className={big ? 'mt-2 text-lg' : 'mt-1.5 text-sm'}>{g.wish ? g.wish.meaning : last ? 'The next wish is coming.' : 'The first wish comes in a moment.'}</p>
        </div>
        <div className="flex items-center gap-6 text-sm">
          {g.wish && <p className={`tabular-nums ${big ? 'text-lg' : ''}`}>Now {g.now}<br />Go to <b>{g.goal}</b></p>}
          {g.wish && <p className={`figure text-right ${big ? 'w-20 text-6xl' : 'w-14 text-4xl'}`} aria-label={`${g.leftSec} seconds left`}>{g.leftSec}</p>}
          <button type="button" className="rounded-full px-3 py-1.5 font-medium underline underline-offset-4 hover:bg-ink-950/10" onClick={() => session.wishes.close()}>Quit</button>
        </div>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-ink-950/15" role="progressbar" aria-label={`Hold it for ${HOLD_SEC} seconds`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(g.held * 100)}>
        <div className="bar h-full w-full bg-ink-600" style={{ transform: `scaleX(${g.held})` }} />
      </div>
      <p className="mt-2 text-sm tabular-nums">Wish {Math.min(WISHES, g.index + 1)} of {WISHES}. {g.score} points so far.</p>
    </div>
  )
}
