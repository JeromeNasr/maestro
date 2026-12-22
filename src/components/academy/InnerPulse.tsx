import { useEffect, useRef, useState } from 'react'
import { ALONE, evaluatePulse, HEARD, pulseVerdict, type PulseResult } from '@/academy/innerPulse'
import { FAMILY_COLOR, PAPER_DIM } from '@/lib/theme'

const COLORS = Object.values(FAMILY_COLOR)
type Phase = 'idle' | 'heard' | 'alone' | 'done'

/** A conductor carries the tempo in their head. Hear eight clicks, keep tapping in silence, and see how far you wandered. */
export function InnerPulse() {
  const [bpm, setBpm] = useState(76)
  const [phase, setPhase] = useState<Phase>('idle')
  const [count, setCount] = useState(0)
  const [result, setResult] = useState<PulseResult | null>(null)
  const ctx = useRef<AudioContext | null>(null)
  const taps = useRef<number[]>([])
  const silentFrom = useRef(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const clear = () => timers.current.splice(0).forEach(clearTimeout)
  useEffect(() => () => {
    clear()
    void ctx.current?.close()
    ctx.current = null
  }, [])

  const finish = () => {
    clear()
    setResult(evaluatePulse(taps.current, bpm))
    setPhase('done')
  }
  const start = async () => {
    clear()
    if (typeof AudioContext === 'undefined') return
    const c = (ctx.current ??= new AudioContext())
    await c.resume()
    taps.current = []
    setResult(null)
    setCount(0)
    setPhase('heard')
    const beat = 60 / bpm
    const t0 = c.currentTime + 0.4
    for (let i = 0; i < HEARD; i++) {
      const o = c.createOscillator()
      const g = c.createGain()
      o.frequency.value = i % 4 === 0 ? 1320 : 880
      g.gain.setValueAtTime(0.25, t0 + i * beat)
      g.gain.exponentialRampToValueAtTime(0.001, t0 + i * beat + 0.07)
      o.connect(g).connect(c.destination)
      o.start(t0 + i * beat)
      o.stop(t0 + i * beat + 0.08)
      timers.current.push(setTimeout(() => setCount(i + 1), (0.4 + i * beat) * 1000))
    }
    silentFrom.current = performance.now() + (0.4 + (HEARD - 0.5) * beat) * 1000
    timers.current.push(setTimeout(() => { setPhase('alone'); setCount(0) }, (0.4 + (HEARD - 0.5) * beat) * 1000))
    timers.current.push(setTimeout(finish, (0.4 + (HEARD + ALONE * 1.6) * beat) * 1000)) // stopped tapping: judge what there is
  }
  const tap = () => {
    const now = performance.now()
    if ((phase !== 'heard' && phase !== 'alone') || now < silentFrom.current) return // tapping along with the clicks is welcome but not counted
    taps.current.push(now)
    setCount(taps.current.length)
    if (taps.current.length >= ALONE) finish()
  }
  const running = phase === 'heard' || phase === 'alone'
  const lit = phase === 'heard' ? count : 0
  return (
    <section aria-labelledby="pulse-h" className="mt-20 grid gap-x-14 gap-y-8 rounded-md bg-ink-900 p-6 sm:p-10 lg:grid-cols-[1fr_1.3fr]" data-testid="inner-pulse">
      <div>
        <h2 id="pulse-h" className="text-4xl">Is there a clock in you?</h2>
        <p className="mt-4 text-ivory-dim">A conductor has to carry the tempo without hearing it. Listen to eight clicks and tap along. Then the clicks stop: keep going alone for sixteen beats and see where you end up.</p>
        <label className="mt-6 flex items-center gap-3 text-sm text-ivory-dim">
          Tempo
          <input type="range" min={50} max={140} value={bpm} disabled={running} onChange={(e) => { setBpm(Number(e.target.value)); setPhase('idle') }} aria-label="Tempo of the clicks" className="min-w-0 flex-1" />
          <span className="w-10 text-right tabular-nums text-ivory">{bpm}</span>
        </label>
        <button type="button" className="btn btn-ghost mt-5" onClick={() => void start()}>{running ? 'Start over' : phase === 'done' ? 'Try again' : 'Play the clicks'}</button>
      </div>
      <div className="flex min-h-[15rem] flex-col items-center justify-center gap-5 text-center">
        {phase === 'done' ? (
          <div role="status" className="w-full" data-testid="pulse-result">
            {result ? (
              <>
                <p className="figure text-6xl">{result.driftPct > 0 ? '+' : ''}{result.driftPct.toFixed(1)}%</p>
                <p className="mt-3">{pulseVerdict(result)}</p>
                <Drift r={result} />
              </>
            ) : <p>That was fewer than eight taps in the silence, too few to say anything. Try again.</p>}
          </div>
        ) : (
          <>
            <button type="button" onPointerDown={tap} onKeyDown={(e) => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); tap() } }} disabled={!running} className="flex h-36 w-36 select-none touch-manipulation items-center justify-center rounded-full bg-gold font-display text-2xl font-extrabold text-ink-950 active:scale-95 disabled:bg-ink-700 disabled:text-ivory-dim" aria-label="Tap in the silence">Tap</button>
            <p role="status" className="min-h-[1.5rem] text-ivory-dim">{phase === 'heard' ? `Listen: ${lit} of ${HEARD}` : phase === 'alone' ? `On your own now: ${count} of ${ALONE}` : 'Press “Play the clicks”, then tap here or press Space.'}</p>
          </>
        )}
      </div>
    </section>
  )
}

/** Each bar is one tap: above the line you were ahead of the clicks, below it behind. The scale is one whole beat unless you went further. */
function Drift({ r }: { r: PulseResult }) {
  const max = Math.max(1, ...r.ahead.map(Math.abs))
  const w = 320 / r.ahead.length
  return (
    <figure className="mx-auto mt-6 max-w-md">
      <svg viewBox="0 0 320 90" className="w-full" role="img" aria-label={`After ${r.ahead.length} taps you were ${Math.abs(r.ahead.at(-1)!).toFixed(2)} beats ${r.ahead.at(-1)! >= 0 ? 'ahead' : 'behind'}`}>
        {r.ahead.map((a, i) => {
          const h = Math.max(1.5, (Math.abs(a) / max) * 42)
          return <rect key={i} x={i * w + 2} y={a >= 0 ? 45 - h : 45} width={w - 4} height={h} fill={COLORS[i % 4]} />
        })}
        <rect y="44.5" width="320" height="1" fill={PAPER_DIM} />
      </svg>
      <figcaption className="text-sm text-ivory-dim">Up is ahead of the clicks, down is behind. At the end: {Math.abs(r.ahead.at(-1)!).toFixed(2)} beats {r.ahead.at(-1)! >= 0 ? 'ahead' : 'behind'}.</figcaption>
    </figure>
  )
}
