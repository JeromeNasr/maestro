import type { ReactNode } from 'react'
import { Link } from '@/lib/router'
import { FAMILY_COLOR, VELVET } from '@/lib/theme'
import { arrivalTwist, selectComposition } from '@/library/selection'

const { strings, woodwinds, brass, percussion } = FAMILY_COLOR
const Pic = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 200 88" className="h-auto w-full" aria-hidden="true">{children}</svg>

/** Eight notes; the hand is on one of them. */
const Lanes = () => (
  <Pic>
    {Array.from({ length: 8 }, (_, i) => <rect key={i} x="0" y={i * 11} width="200" height="8" rx="2" fill={i === 2 ? strings : VELVET} opacity={i === 2 ? 1 : 0.16} />)}
    <path d="M8 74C50 76 62 20 96 24s34 34 62 2" fill="none" stroke={VELVET} strokeWidth="4" strokeLinecap="round" />
    <circle cx="160" cy="26" r="11" fill={VELVET} />
  </Pic>
)
const LAYERS: [string, string][] = [[strings, 'x..x..x.x...x...'], [woodwinds, '..x...x...x.x.x.'], [brass, 'x.......x...x...'], [percussion, 'x.x.x.x.x.x.x.xx']]
const Loop = () => (
  <Pic>{LAYERS.flatMap(([c, row], y) => [...row].map((k, x) => <rect key={`${x}.${y}`} x={x * 12.6} y={y * 23} width="10" height="18" rx="2" fill={k === 'x' ? c : VELVET} opacity={k === 'x' ? 1 : 0.12} />))}</Pic>
)
/** One small tune opens out into many voices. */
const Grow = () => (
  <Pic>
    <circle cx="14" cy="44" r="9" fill={VELVET} />
    {[strings, woodwinds, brass, percussion].map((c, i) => {
      const r = 46 + i * 40
      return <path key={c} d={`M${14 + r * 0.88} ${44 - r * 0.47}A${r} ${r} 0 0 1 ${14 + r * 0.88} ${44 + r * 0.47}`} fill="none" stroke={c} strokeWidth={14 + i * 6} />
    })}
  </Pic>
)
const FIFTH = [[0, 20], [22, 20], [44, 20], [66, 46], [116, 32], [138, 32], [160, 32], [182, 58]]
const Flip = () => (
  <Pic>
    {FIFTH.map(([x, y], i) => <circle key={i} cx={x + 7} cy={y * 0.6 - 2} r="6" fill={VELVET} opacity=".3" />)}
    <rect x="0" y="42" width="200" height="3" fill={VELVET} />
    {FIFTH.map(([x, y], i) => <circle key={`d${i}`} cx={x + 7} cy={89 - y * 0.6} r="6" fill={i % 4 === 3 ? percussion : VELVET} />)}
  </Pic>
)
const Who = () => (
  <Pic>
    {[strings, woodwinds, brass, percussion].map((c, i) => <rect key={c} x={i * 51} y="0" width="46" height="88" rx="4" fill={i === 1 ? c : VELVET} opacity={i === 1 ? 1 : 0.14} />)}
    <text x="74" y="62" textAnchor="middle" fontSize="50" fontWeight="900" fill={VELVET} className="font-display">?</text>
  </Pic>
)

const THINGS: { to: string; name: ReactNode; says: string; pic: ReactNode; go?: () => void }[] = [
  { to: '/air', name: 'Play the air', says: 'Raise your hand and a violin goes up with it. Close your fist and it stops. There are drums too.', pic: <Lanes /> },
  { to: '/air#loop-h', name: 'Be the whole orchestra', says: 'Play a part, let it repeat, and add the next one on top. Up to six of you.', pic: <Loop /> },
  { to: '/air#loop-h', name: 'Conduct your own tune', says: 'Make up a melody. The full orchestra learns it at once and waits for your baton.', pic: <Grow /> },
  {
    to: '/studio', name: <>Turn Beethoven <span className="inline-block rotate-180">over</span></>, says: 'The Fifth, upside down. Or backwards, or all on tuba: the Studio has seven ways to spoil a masterpiece.', pic: <Flip />,
    go: () => {
      selectComposition('beethoven-symphony-5-i')
      arrivalTwist.set('upside-down')
    },
  },
  { to: '/orchestra#guess-h', name: 'Name that instrument', says: 'One of them plays and you say who. Easy at first, then all four are cousins.', pic: <Who /> },
]

/** The things to play with, as the bill of a concert. */
export function PlayList() {
  return (
    <section aria-labelledby="play-h" className="bg-ivory text-ink-950">
      <div className="mx-auto max-w-[90rem] px-4 py-16 sm:px-8 sm:py-20">
        <h2 id="play-h" className="max-w-xl text-xl font-bold">You don’t have to conduct. You can also:</h2>
        <ul className="mt-6">
          {THINGS.map((t, i) => (
            <li key={i} className="border-t-2 border-ink-950/15">
              <Link to={t.to} onClick={t.go} className="group grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-x-5 gap-y-2 py-6 sm:grid-cols-[1fr_12.5rem] sm:gap-x-12 sm:py-7">
                <span className="wrap-any">
                  <span className="block font-display text-[clamp(1.7rem,4.6vw,4rem)] font-black leading-[.98] tracking-[-.01em] underline decoration-transparent decoration-[.09em] underline-offset-[.14em] transition-[text-decoration-color] duration-200 group-hover:decoration-gold">{t.name}</span>
                  <span className="mt-2 block max-w-xl font-medium sm:mt-3">{t.says}</span>
                </span>
                {t.pic}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
