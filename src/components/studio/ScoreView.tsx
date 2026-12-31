import { useEffect, useMemo, useRef } from 'react'
import { barIndexAt, barsOf } from '@/audio/bars'
import { indexScore, visibleNotes } from '@/audio/scoreView'
import type { ConductingSession } from '@/conducting/conductingSession'
import { isLite } from '@/lib/perf'
import { noteName } from '@/lib/notes'
import { FAMILY_COLOR, PAPER } from '@/lib/theme'
import { useScore, useStudio } from './useConductingSession'

const AHEAD = 14
const BEHIND = 3

/** A scrolling piano roll of the piece with a playhead: what is coming, and where you are. Drawn from the real score. */
export function ScoreView({ session }: { session: ConductingSession }) {
  const title = useStudio(session, (s) => s.composition?.title ?? 'the piece')
  const canvas = useRef<HTMLCanvasElement>(null)
  const score = useScore(session)
  const idx = useMemo(() => (score ? indexScore(score) : null), [score])

  useEffect(() => {
    const c = canvas.current
    if (!c || !idx || !score) return
    let raf = 0
    let last = 0
    const bars = barsOf(score)
    const draw = () => {
      const ctx = c.getContext('2d')
      if (!ctx) return
      const w = c.width
      const h = c.height
      const pos = session.livePosition
      const from = pos - BEHIND
      const to = pos + AHEAD
      const px = (b: number) => ((b - from) / (to - from)) * w
      const span = idx.hi - idx.lo + 1
      const py = (m: number) => h - 8 - ((m - idx.lo + 0.5) / span) * (h - 8)
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(255,241,236,.14)'
      for (let i = barIndexAt(bars, from); i < bars.length && bars[i].start < to; i++) ctx.fillRect(Math.round(px(bars[i].start)), 0, 1, h)
      const noteH = Math.max(3, Math.min(14, h / span - 1))
      for (const n of visibleNotes(idx, from, to)) {
        ctx.fillStyle = FAMILY_COLOR[n.section]
        if (n.kit) {
          ctx.fillRect(px(n.startBeat), h - 6, 3, 6)
          continue
        }
        const x0 = px(n.startBeat)
        const x1 = px(n.startBeat + n.durationBeats)
        ctx.globalAlpha = pos >= n.startBeat && pos < n.startBeat + n.durationBeats ? 1 : x1 < px(pos) ? 0.28 : 0.62
        ctx.fillRect(x0, py(Math.max(idx.lo, Math.min(idx.hi, n.midi))) - noteH / 2, Math.max(2, x1 - x0 - 1), noteH)
        ctx.globalAlpha = 1
      }
      ctx.fillStyle = PAPER
      ctx.fillRect(Math.round(px(pos)) - 1, 0, 2, h)
    }
    const loop = (now: number) => {
      raf = 0
      if (now - last >= (isLite() ? 62 : 30)) {
        last = now
        draw()
      }
      if (session.transport === 'playing') raf = requestAnimationFrame(loop)
      else draw()
    }
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(loop)
    }
    wake()
    let t = session.transport
    const off = session.audioStore.subscribe(() => {
      if (session.transport !== t) {
        t = session.transport
        wake()
      }
    })
    return () => {
      off()
      cancelAnimationFrame(raf)
    }
  }, [idx, score, session])

  if (!idx) return null
  return (
    <div className="flex h-full flex-col">
      <canvas ref={canvas} width={900} height={400} className="min-h-0 w-full flex-1" role="img" aria-label={`Scrolling score of ${title}; the white line is where the music is now`} data-testid="score-view" />
      <p className="mt-2 text-sm text-ivory-dim">From {noteName(idx.lo)} at the bottom to {noteName(idx.hi)} at the top. The white line is now.</p>
    </div>
  )
}
