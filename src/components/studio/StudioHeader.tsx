import type { ConductingSession } from '@/conducting/conductingSession'
import { conductingLabel } from '@/library/meters'
import { TWISTS, twistInfo, type TwistId } from '@/audio/twist'
import { COMPOSITIONS } from '@/library/compositions'
import { selectComposition } from '@/library/selection'
import { useAudio, useStudio } from './useConductingSession'

const AVAILABLE = COMPOSITIONS.filter((x) => x.status === 'available')

/** A piece and a twist nobody asked for (never the ones that are on already). */
function surprise(session: ConductingSession) {
  const now = session.snapshot
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]
  const c = pick(AVAILABLE.filter((x) => x.id !== now.composition?.id))
  session.setTwist(pick(TWISTS.filter((t) => t.id !== 'none' && t.id !== now.twist)).id)
  selectComposition(c.id)
  void session.selectComposition(c.id)
}

export function StudioHeader({ session, all }: { session: ConductingSession; all: boolean }) {
  const s = useStudio(session, (x) => ({ c: x.composition, ts: x.timeSignature, twist: x.twist }))
  const locked = useAudio(session, (a) => a.transport === 'playing' || a.transport === 'paused')
  const c = s.c
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div className="min-w-0">
        <h1 className="wrap-any text-3xl sm:text-4xl">{c?.title ?? 'No composition selected'}</h1>
        {c && <p className="mt-1.5 text-ivory-dim">{c.composer}</p>}
        {s.twist !== 'none' && <p className="mt-1.5 text-gold" data-testid="twist-says">{twistInfo(s.twist).says}</p>}
      </div>
      <div className="flex flex-wrap items-end gap-3 text-sm text-ivory-dim">
        <button type="button" className="btn btn-ghost" disabled={locked} title="Another piece, with a twist" onClick={() => surprise(session)}>Surprise me</button>
        <label className="flex flex-col gap-1">
          Composition
          <select
            value={c?.id ?? ''} disabled={locked} title={locked ? 'Stop the piece to change composition' : undefined}
            onChange={(e) => {
              selectComposition(e.target.value)
              void session.selectComposition(e.target.value)
            }}
            className="field max-w-[16rem] px-2 py-2 disabled:opacity-60"
          >
            {c && !AVAILABLE.includes(c) && <option value={c.id}>{c.title}</option>}
            {AVAILABLE.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>
        </label>
        {(all || s.twist !== 'none') && <label className="flex flex-col gap-1">
          Twist
          <select value={s.twist} disabled={locked || !c} title={locked ? 'Stop the piece to change the twist' : 'Play a joke on the score'} onChange={(e) => session.setTwist(e.target.value as TwistId)} className="field px-2 py-2 disabled:opacity-60">
            {TWISTS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>}
        {all && <label className="flex flex-col gap-1">
          Conduct in
          <select
            value={s.ts} disabled={locked || !c || c.conductingOptions.length < 2}
            title={locked ? 'Stop or finish the piece to change the pattern' : c && c.conductingOptions.length < 2 ? 'This piece supports one conducting pattern' : undefined}
            onChange={(e) => session.setTimeSignature(e.target.value as typeof s.ts)}
            className="field px-2 py-2 disabled:opacity-60"
          >
            {(c?.conductingOptions ?? [s.ts]).map((ts) => <option key={ts} value={ts}>{c ? conductingLabel(c, ts) : ts}</option>)}
          </select>
        </label>}
      </div>
    </div>
  )
}
