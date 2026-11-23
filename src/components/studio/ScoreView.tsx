import { useEffect, useMemo, useRef } from 'react'
import { indexScore, visibleNotes } from '@/audio/scoreView'
import type { ConductingSession } from '@/conducting/conductingSession'
import { isLite } from '@/lib/perf'
import { noteName } from '@/lib/notes'
import { useAudio, useStudio } from './useConductingSession'

const COLORS: Record<string, string> = { strings: '#c4a35a', woodwinds: '#9fb8a0', brass: '#d98e5a', percussion: '#b9a7d6' }
const AHEAD = 14
const BEHIND = 3

/** A scrolling piano-roll of the piece with a playhead: what is coming, and where you are. Drawn from the real score. */
export function ScoreView({ session }: { session: ConductingSession }) {
  const studio = useStudio(session)
  const audio = useAudio(session)
  const canvas = useRef<HTMLCanvasElement>(null)
  const score = session.loadedScore
  const idx = useMemo(() => (score ? indexScore(score) : null), [score])
  const live = useRef({ pos: 0, at: 0, bpm: 0, playing: false })
  useEffect(() => {
    live.current = { pos: audio.positionBeats, at: performance.now(), bpm: audio.currentBpm ?? 0, playing: audio.transport === 'playing' }
  }, [audio.positionBeats, audio.currentBpm, audio.transport])

  useEffect(() => {
    const c = canvas.current
    if (!c || !idx || !score) return
    let raf = 0
    let last = 0
    const bpb = score.beatsPerBar
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      if (now - last < (isLite() ? 66 : 33)) return // 30 fps (15 in Lite) is plenty for a scrolling roll
      last = now
      const ctx = c.getContext('2d')
      if (!ctx) return
      const w = c.width
      const h = c.height
      const l = live.current
      const pos = l.playing ? l.pos + ((now - l.at) / 60000) * l.bpm : l.pos
      const from = pos - BEHIND
      const to = pos + AHEAD
      const px = (b: number) => ((b - from) / (to - from)) * w
      const span = idx.hi - idx.lo + 1
      const py = (m: number) => h - ((m - idx.lo + 0.5) / span) * h
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(243,236,220,.07)'
      ctx.fillRect(0, 0, w, h)
      // bar lines
      ctx.strokeStyle = 'rgba(243,236,220,.12)'
      ctx.lineWidth = 1
      for (let b = Math.ceil(from / bpb) * bpb; b < to; b += bpb) {
        const x = Math.round(px(b)) + 0.5
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, h)
        ctx.stroke()
      }
      const noteH = Math.max(2, Math.min(8, h / span - 1))
      for (const n of visibleNotes(idx, from, to)) {
        if (n.kit) continue
        const x0 = px(n.startBeat)
        const x1 = px(n.startBeat + n.durationBeats)
        const sounding = pos >= n.startBeat && pos < n.startBeat + n.durationBeats
        ctx.globalAlpha = sounding ? 1 : x1 < px(pos) ? 0.3 : 0.75
        ctx.fillStyle = COLORS[n.section] ?? '#ccc'
        ctx.fillRect(x0, py(Math.max(idx.lo, Math.min(idx.hi, n.midi))) - noteH / 2, Math.max(2, x1 - x0 - 1), noteH)
      }
      ctx.globalAlpha = 1
      // percussion ticks along the bottom
      ctx.fillStyle = COLORS.percussion
      for (const n of visibleNotes(idx, from, to)) if (n.kit) ctx.fillRect(px(n.startBeat), h - 4, 2, 4)
      // playhead
      const hx = Math.round(px(pos)) + 0.5
      ctx.strokeStyle = '#f3ecdc'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(hx, 0)
      ctx.lineTo(hx, h)
      ctx.stroke()
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [idx, score])

  if (studio.load !== 'ready' || !idx) return null
  return (
    <section className="panel p-4" aria-labelledby="score-h">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="score-h" className="font-sans text-sm font-medium tracking-wide">Piano roll</h2>
        <span className="text-xs text-ivory-mute">Bar {audio.bar} · {noteName(idx.lo)} – {noteName(idx.hi)}</span>
      </header>
      <canvas ref={canvas} width={720} height={150} className="mt-3 h-[150px] w-full" role="img" aria-label={`Scrolling score of ${studio.composition?.title ?? 'the piece'}; the white line is where the music is now`} data-testid="score-view" />
      <p className="mt-2 flex flex-wrap gap-x-4 text-[11px] text-ivory-mute">
        {Object.entries(COLORS).map(([k, c]) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-3" style={{ background: c }} />{k}</span>
        ))}
      </p>
    </section>
  )
}
