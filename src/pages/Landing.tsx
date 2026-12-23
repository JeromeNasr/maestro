import { Link } from '@/lib/router'
import { HeroStage } from '@/components/stage/HeroStage'
import { PlayList } from '@/components/home/PlayList'
import { CompositionArt } from '@/components/ui/CompositionArt'
import { Crescendo } from '@/components/ui/Crescendo'
import { COMPOSITIONS, formatDuration } from '@/library/compositions'
import { selectComposition } from '@/library/selection'
import { SECTIONS } from '@/orchestra/sections'

const FAMILY: Record<string, { bg: string; line: string }> = {
  strings: { bg: 'bg-strings', line: 'Violins, violas, cellos and basses. Half the orchestra, and the first to notice your hands.' },
  woodwinds: { bg: 'bg-woodwinds', line: 'Flutes, oboes, clarinets, bassoons. They breathe when you do.' },
  brass: { bg: 'bg-brass', line: 'Horns, trumpets, trombones, tuba. Ask politely; they are louder than they look.' },
  percussion: { bg: 'bg-percussion', line: 'Timpani, drums, cymbals, triangle. Fifty bars of waiting, then exactly one moment.' },
}

export function Landing() {
  const available = COMPOSITIONS.filter((c) => c.status === 'available')
  return (
    <>
      <section className="overflow-hidden">
        <div className="mx-auto max-w-[90rem] px-4 pt-8 sm:px-8 sm:pt-12">
          <h1 className="text-[clamp(3.6rem,8.6vw,8.4rem)] leading-[.86] tracking-[-.02em]"><Crescendo text="Pick up the baton." /></h1>
          <div className="mt-8 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,24rem)_1fr]">
            <div className="lg:pb-12 lg:pt-6">
              <p className="text-xl leading-snug">
                Stand in front of your webcam and beat time. An orchestra of real recorded instruments follows your right hand for speed and your left for loudness.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
                <Link to="/studio" className="btn btn-gold !px-7 !py-3.5 !text-base">Step onto the podium</Link>
                <Link to="/air" className="textlink">Or play an instrument in the air</Link>
                <Link to="/academy" className="textlink">Learn to conduct first</Link>
              </div>
              <p className="mt-8 text-sm text-ivory-dim">Your video never leaves this computer. No account, nothing to install, and no camera needed to try it. Works best in Chrome or Edge.</p>
            </div>
            <div className="-mx-2 sm:mx-0"><HeroStage /></div>
          </div>
        </div>
      </section>

      <PlayList />

      <section className="bg-ink-900">
        <div className="mx-auto max-w-[90rem] px-4 py-20 sm:px-8">
          <h2 className="text-4xl sm:text-5xl">Tonight’s programme</h2>
          <ul className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {available.map((c) => (
              <li key={c.id}>
                <Link to="/studio" onClick={() => selectComposition(c.id)} className="group block">
                  <span className="block aspect-[5/4] overflow-hidden rounded-md"><CompositionArt id={c.id} className="transition-transform duration-500 group-hover:rotate-6 group-hover:scale-110" /></span>
                  <span className="mt-3 block font-display text-lg font-bold leading-tight group-hover:text-gold">{c.title}</span>
                  <span className="mt-1 block text-sm text-ivory-dim">{c.composer}, {formatDuration(c.durationSec)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-10 max-w-2xl text-ivory-dim">The classics come from public scores whose licences we checked one by one; three short pieces are our own. <Link to="/library" className="textlink">Sources and your own MIDI files</Link></p>
        </div>
      </section>

      <section className="mx-auto grid max-w-[90rem] gap-x-16 gap-y-8 px-4 py-20 sm:px-8 lg:grid-cols-[1fr_1.4fr]">
        <h2 className="text-4xl sm:text-5xl">What your hands do</h2>
        <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {[
            ['Raise both, hold still', 'The players lift their instruments. Hold for a moment and the music begins.'],
            ['Right hand beats', 'Down, left, right, up for four. Speed up and they hurry; slow down and they wait for you.'],
            ['Left hand rises and falls', 'High for loud, low for a whisper, and everything in between.'],
            ['One to four fingers', 'Tuck your thumb to take one family by the hand, then lift or lower it alone. A fist lets go.'],
          ].map(([t, d]) => (
            <div key={t}><dt className="font-display text-xl font-bold">{t}</dt><dd className="mt-1.5 text-ivory-dim">{d}</dd></div>
          ))}
        </dl>
      </section>

      <section aria-label="The four families" className="grid text-ink-950 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((s) => (
          <Link key={s.id} to={`/orchestra#${s.id}`} className={`${FAMILY[s.id].bg} group flex min-h-[15rem] flex-col justify-between p-6 sm:p-8`}>
            <h2 className="text-3xl transition-transform duration-300 group-hover:translate-x-1">{s.label}</h2>
            <p className="font-medium">{FAMILY[s.id].line}</p>
          </Link>
        ))}
      </section>
    </>
  )
}
