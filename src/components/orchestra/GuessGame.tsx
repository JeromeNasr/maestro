import { useEffect, useRef, useState } from 'react'
import type { InstrumentPreview } from '@/audio/instrumentPreview'
import { createPersistentStore, useStore } from '@/lib/store'
import { ask, type GuessItem, type Question } from '@/orchestra/guess'
import { FAMILIES } from '@/orchestra/lore'

const ITEMS: GuessItem[] = FAMILIES.flatMap((f) => f.instruments.map((i) => ({ id: i.sound, name: i.name, family: f.id, range: i.range ?? null })))
const bestStreak = createPersistentStore<number>('maestro.guess.v1', 0, (raw) => (typeof raw === 'number' && raw >= 0 && raw < 10_000 ? Math.floor(raw) : 0))

/** One instrument plays out of sight; which is it? A right answer keeps the streak alive. */
export function GuessGame({ preview }: { preview: InstrumentPreview }) {
  const best = useStore(bestStreak)
  const [q, setQ] = useState<Question | null>(null)
  const [said, setSaid] = useState<GuessItem | null>(null)
  const [streak, setStreak] = useState(0)
  const [failed, setFailed] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const hear = async (x: Question) => {
    setFailed(false)
    try {
      await preview.playSequence(x.answer.id, x.answer.range ? x.notes.map((midi) => ({ midi })) : [{ midi: 60, velocity: 0.4 }, { midi: 60, velocity: 0.95 }], x.answer.range ? { noteSeconds: 0.55, gap: 0.45 } : { gap: 1.1 })
    } catch {
      if (alive.current) setFailed(true)
    }
  }
  const next = (from: number) => {
    const x = ask(ITEMS, from, q?.answer.id ?? null, Math.random)
    setStreak(from)
    setSaid(null)
    setQ(x)
    void hear(x)
  }
  const choose = (c: GuessItem) => {
    if (!q || said) return
    setSaid(c)
    if (c.id !== q.answer.id) return
    setStreak(streak + 1)
    if (streak + 1 > best) bestStreak.set(streak + 1)
  }
  const right = said !== null && said.id === q?.answer.id
  return (
    <section aria-labelledby="guess-h" className="mx-auto mb-14 max-w-[90rem] px-4 sm:px-8" data-testid="guess" data-answer={said ? q?.answer.id : undefined}>
      <div className="rounded-md bg-ivory p-6 text-ink-950 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <div>
            <h2 id="guess-h" className="text-3xl sm:text-4xl">Who is playing?</h2>
            <p className="mt-2 font-medium">{q ? `${streak} in a row${best ? `, best ${best}` : ''}` : `One instrument plays, and you name it. It gets harder as you go.${best ? ` Your best is ${best} in a row.` : ''}`}</p>
          </div>
          {q ? <button type="button" className="btn bg-ink-950 text-ivory hover:bg-ink-700" onClick={() => void hear(q)}>Hear it again</button> : <button type="button" className="btn bg-ink-950 text-ivory hover:bg-ink-700" onClick={() => next(0)}>Play the first one</button>}
        </div>
        {q && (
          <>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {q.choices.map((c) => {
                const answer = said !== null && c.id === q.answer.id
                const wrong = said?.id === c.id && !answer
                return <button key={c.id} type="button" aria-disabled={said !== null} onClick={() => choose(c)} className={`rounded-md px-4 py-4 text-left font-display text-lg font-bold ${answer ? 'bg-gold' : wrong ? 'bg-ink-950 text-ivory line-through' : said ? 'bg-ink-950/10 opacity-60' : 'bg-ink-950/10 hover:bg-gold'}`}>{c.name}</button>
              })}
            </div>
            <div className="mt-5 flex min-h-[2.75rem] flex-wrap items-center gap-5">
              <p role="status" className="font-medium">{failed ? 'The recording could not be loaded.' : said ? (right ? 'Yes!' : `That was the ${q.answer.name.toLowerCase()}.`) : ''}</p>
              {said && <button type="button" className="btn bg-ink-950 text-ivory hover:bg-ink-700" onClick={() => next(right ? streak : 0)}>{right ? 'Next one' : 'Start again'}</button>}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
