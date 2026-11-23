import { Celebrate } from '@/components/fx/Celebrate'
import { useEffect, useRef, useState } from 'react'
import type { ConductingSession } from '@/conducting/conductingSession'
import { GOALS, practiceTotals, type GoalKind } from '@/conducting/practice'
import { useStore } from '@/lib/store'

/** Pick a small goal and watch the run build as you conduct; completions are counted on this device. */
export function PracticePanel({ session }: { session: ConductingSession }) {
  const p = useStore(session.practice.store)
  const totals = useStore(practiceTotals)
  const [party, setParty] = useState(false)
  const seen = useRef(p.completions)
  useEffect(() => {
    if (p.completions > seen.current) setParty(true)
    seen.current = p.completions
  }, [p.completions])
  const need = p.goal ? GOALS[p.goal].need : 1
  return (
    <section className="panel p-4" aria-labelledby="pr-h">
      <Celebrate show={party} label="Goal reached!" onDone={() => setParty(false)} />
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="pr-h" className="font-sans text-sm font-medium tracking-wide">Practice goal</h2>
        <span className="text-xs text-ivory-mute" data-testid="practice-totals">Completed: {totals.steady + totals.tempo + totals.clean} · longest run {totals.bestRun}</span>
      </header>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Choose a goal">
        {(Object.keys(GOALS) as GoalKind[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={p.goal === k} onClick={() => session.practice.setGoal(p.goal === k ? null : k)}
            className={`rounded-sm border px-3 py-1.5 text-xs transition-colors ${p.goal === k ? 'border-gold bg-gold/15 text-gold' : 'border-ivory/15 text-ivory-dim hover:border-gold/50'}`}>
            {GOALS[k].label}
          </button>
        ))}
      </div>
      {p.goal === null ? (
        <p className="mt-3 text-xs text-ivory-mute">Choose a goal, then conduct (camera or virtual conductor). A missed beat starts the run again.</p>
      ) : (
        <div className="mt-3">
          <p className="text-xs text-ivory-dim">{GOALS[p.goal].blurb}</p>
          {p.goal === 'tempo' && (
            <label className="mt-2 flex items-center gap-3 text-xs text-ivory-mute">
              Target
              <input type="range" min={50} max={140} step={1} value={p.targetBpm} onChange={(e) => session.practice.setGoal('tempo', Number(e.target.value))} aria-label="Target tempo" className="min-w-0 flex-1 accent-gold" />
              <span className="w-16 text-right tabular-nums text-ivory">{p.targetBpm} BPM</span>
            </label>
          )}
          <div className="mt-3 h-1.5 overflow-hidden rounded-sm bg-ink-600" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={p.run} aria-label="Beats in the current run">
            <div className="bar h-full w-full bg-gold" style={{ transform: `scaleX(${p.run / need})` }} />
          </div>
          <p className="mt-2 flex justify-between gap-3 text-xs tabular-nums text-ivory-mute"><span data-testid="practice-run">{p.run} / {need}</span><span role="status">{p.hint}</span></p>
        </div>
      )}
    </section>
  )
}
