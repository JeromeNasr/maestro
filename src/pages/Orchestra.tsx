import { useEffect, useState } from 'react'
import { InstrumentPreview } from '@/audio/instrumentPreview'
import { GuessGame } from '@/components/orchestra/GuessGame'
import { InstrumentListen } from '@/components/orchestra/InstrumentListen'
import { StageSvg } from '@/components/stage/StageSvg'
import { FAMILY_COLOR } from '@/lib/theme'
import type { SectionId } from '@/orchestra/sections'
import type { InstrumentId } from '@/audio/instruments'
import { SolfegeKeys } from '@/components/fx/SolfegeKeys'
import { noteName } from '@/lib/notes'
import { FAMILIES, FUN_FACTS, WARDROBE, type InstrumentLore } from '@/orchestra/lore'

const LO = 24 // C1
const HI = 108 // C8
const OCTAVES = [24, 36, 48, 60, 72, 84, 96, 108]
const nm = (m: number) => noteName(m, { flats: true })

/** The usual sounding range of an instrument drawn along a seven-octave line (C1–C8). */
function RangeStrip({ range, label, color }: { range: [number, number]; label: string; color: string }) {
  const x = (m: number) => ((m - LO) / (HI - LO)) * 100
  return (
    <svg viewBox="0 0 100 9" preserveAspectRatio="none" className="mt-4 h-[22px] w-full" role="img" aria-label={`${label}: about ${nm(range[0])} to ${nm(range[1])}`}>
      <line x1="0" x2="100" y1="4.5" y2="4.5" stroke="#fff1ec" strokeOpacity=".15" strokeWidth=".5" vectorEffect="non-scaling-stroke" />
      {OCTAVES.map((m) => (
        <line key={m} x1={x(m)} x2={x(m)} y1={m === 60 ? 0.5 : 2.5} y2={m === 60 ? 8.5 : 6.5} stroke="#fff1ec" strokeOpacity={m === 60 ? 0.5 : 0.22} strokeWidth=".5" vectorEffect="non-scaling-stroke" />
      ))}
      <rect x={x(range[0])} y="2.6" width={x(range[1]) - x(range[0])} height="3.8" fill={color} />
    </svg>
  )
}

function Instrument({ i, color, preview, open, onToggle }: { i: InstrumentLore; color: string; preview: InstrumentPreview; open: boolean; onToggle: (open: boolean) => void }) {
  return (
    <li id={`i-${i.sound}`} className="scroll-mt-6 rounded-md bg-ink-900 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-2xl">{i.name}</h3>
        <span className="text-sm tabular-nums text-ivory-dim">{i.range ? `${nm(i.range[0])} to ${nm(i.range[1])}` : 'unpitched'}</span>
      </div>
      <p className="mt-1.5 text-ivory-dim">{i.voice}</p>
      {i.range && <RangeStrip range={i.range} label={i.name} color={color} />}
      <InstrumentListen i={i} preview={preview} />
      <details className="mt-4" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
        <summary className="font-medium hover:text-gold">Its place in the orchestra, and who played it best</summary>
        <p className="mt-3 text-ivory-dim">{i.detail}</p>
        <ul className="mt-3 space-y-1.5">
          {i.famous.map((f) => <li key={f.name} className="text-ivory-dim"><span className="font-semibold text-ivory">{f.name}</span>, {f.note}</li>)}
        </ul>
      </details>
    </li>
  )
}

const BAND: Record<SectionId, string> = { strings: 'bg-strings', woodwinds: 'bg-woodwinds', brass: 'bg-brass', percussion: 'bg-percussion' }
const SAME: Partial<Record<InstrumentId, InstrumentId>> = { violins2: 'violins' }

export function Orchestra() {
  // one player for the whole page, so only one instrument sounds at a time; its audio context closes when you leave
  const [preview] = useState(() => new InstrumentPreview())
  useEffect(() => () => preview.close(), [preview])
  const [open, setOpen] = useState<InstrumentId | null>(null)
  const go = (id: InstrumentId) => {
    const to = SAME[id] ?? id
    setOpen(to)
    document.getElementById(`i-${to}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  return (
    <>
      <section className="mx-auto grid max-w-[90rem] gap-x-14 gap-y-10 px-4 pb-14 pt-10 sm:px-8 lg:grid-cols-[1fr_1.15fr] lg:items-end">
        <div>
          <h1 className="text-[clamp(1.6rem,8.4vw,3.75rem)]">Who is in the orchestra, and what they do</h1>
          <p className="mt-6 max-w-xl text-lg text-ivory-dim">
            Four families, about twenty kinds of instrument, and one person in front who makes no sound at all. Hear each one, find out where it sits, and see what the conductor wears.
          </p>
        </div>
        <div>
          <StageSvg bright="all" onPick={go} verb="Go to the" label="A typical seating plan: strings in a fan at the front, woodwinds behind them, then brass, with percussion at the back. Choose a desk to read about it." />
          <p className="mt-3 text-sm text-ivory-dim">A typical stage from above, podium at the bottom. Choose a desk to read about it. Seating varies between orchestras.</p>
        </div>
      </section>

      <GuessGame preview={preview} />

      {FAMILIES.map((f) => (
        <section key={f.id} id={f.id} aria-labelledby={`h-${f.id}`} className="mb-14">
          <header className={`${BAND[f.id]} text-ink-950`}>
            <div className="mx-auto grid max-w-[90rem] gap-x-14 gap-y-3 px-4 py-9 sm:px-8 lg:grid-cols-[1fr_1.6fr] lg:items-end">
              <h2 id={`h-${f.id}`} className="text-[clamp(2rem,12vw,3rem)]">{f.title}</h2>
              <p className="max-w-2xl font-medium">{f.intro}</p>
            </div>
          </header>
          <ul className="mx-auto mt-6 grid max-w-[90rem] items-start gap-4 px-4 sm:px-8 md:grid-cols-2">
            {f.instruments.map((i) => <Instrument key={i.name} i={i} color={FAMILY_COLOR[f.id]} preview={preview} open={open === i.sound} onToggle={(o) => setOpen((cur) => (o ? i.sound : cur === i.sound ? null : cur))} />)}
          </ul>
          {f.id === 'strings' && <p className="mx-auto mt-4 max-w-[90rem] px-4 text-sm text-ivory-dim sm:px-8">The coloured bar is the usual sounding range on a line of seven octaves, Do1 to Do8; the tall tick is middle Do (Do4). Ranges are approximate.</p>}
        </section>
      ))}

      <div className="mx-auto max-w-[90rem] space-y-20 px-4 pb-24 pt-6 sm:px-8">
        <section id="notes" aria-labelledby="h-notes" className="grid gap-x-14 gap-y-6 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <h2 id="h-notes" className="text-4xl">Do, Re, Mi</h2>
            <p className="mt-4 max-w-md text-ivory-dim">Much of the world names notes with syllables instead of letters. Play the scale: every instrument in the orchestra uses the same names.</p>
          </div>
          <SolfegeKeys />
        </section>

        <section id="wardrobe" aria-labelledby="h-wardrobe" className="grid gap-x-14 gap-y-6 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <h2 id="h-wardrobe" className="text-4xl">What the maestro wears</h2>
            <p className="mt-4 max-w-md text-ivory-dim">There is no rule book, only habit: look serious, move freely, and let the audience watch your hands rather than your clothes.</p>
          </div>
          <dl className="space-y-5">
            {WARDROBE.map((w) => (
              <div key={w.item} className="grid gap-x-8 gap-y-1 sm:grid-cols-[12rem_1fr]">
                <dt className="font-display text-lg font-bold">{w.item}</dt>
                <dd className="max-w-xl text-ivory-dim">{w.note}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="details" aria-labelledby="h-details">
          <h2 id="h-details" className="text-4xl">Small details worth knowing</h2>
          <ul className="mt-8 grid gap-x-14 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
            {FUN_FACTS.map((f) => (
              <li key={f.title}>
                <h3 className="text-xl">{f.title}</h3>
                <p className="mt-1.5 text-ivory-dim">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}
