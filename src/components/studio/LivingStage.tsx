import { useEffect, useMemo, useRef } from 'react'
import type { ConductingSession } from '@/conducting/conductingSession'
import { isLite } from '@/lib/perf'
import { SECTIONS } from '@/orchestra/sections'
import { seatAt } from '@/stage/geometry'
import { NoteTrack } from '@/stage/noteTrack'
import { drawMotion, drawSeats, palmToStage, place } from '@/stage/renderer'
import { useGesture, useMix, useStudio } from './useConductingSession'

const RING_MS = 650
const HAND_GONE_MS = 450

/**
 * The orchestra while it plays. Every note of the score lights its own players (low notes to the left of the desk, high to the right),
 * as brightly as they really sound; each beat you give sends a ring out from the podium; the baton follows your right hand.
 * The seats are drawn once and only redrawn when the mix changes. The moving layer is drawn 30 times a second (15 in Lite), and not at
 * all while nothing moves.
 */
export function LivingStage({ session }: { session: ConductingSession }) {
  const box = useRef<HTMLDivElement>(null)
  const seats = useRef<HTMLCanvasElement>(null)
  const motion = useRef<HTMLCanvasElement>(null)
  const ready = useStudio(session, (s) => s.load === 'ready' ? s.composition?.id : null)
  const score = session.loadedScore
  const track = useMemo(() => (ready && score ? new NoteTrack(score) : null), [ready, score])
  const mix = useMix(session, (m) => m)
  const held = useGesture(session, (g) => g.mixer.section)
  const drawBase = useRef(() => {})

  useEffect(() => {
    drawBase.current = () => {
      const c = seats.current
      const ctx = c?.getContext('2d')
      if (!c || !ctx) return
      drawSeats(ctx, c.width, c.height, {
        silent: (s) => session.mixer.sectionGain(s.section) === 0,
        held,
        plays: (id) => !track || track.plays(id),
      })
    }
    drawBase.current()
  }, [session, mix, held, track])

  useEffect(() => {
    const host = box.current
    const c = motion.current
    if (!host || !c) return
    let raf = 0
    let last = 0
    let ringAt = -Infinity
    let handAt = -Infinity
    let baton: { x: number; y: number } | null = null
    const trail: { x: number; y: number }[] = []
    let beat = session.snapshot.lastBeat?.seq
    let playing = session.transport === 'playing'

    const draw = (now: number) => {
      const ctx = c.getContext('2d')
      if (!ctx) return
      if (now - handAt > HAND_GONE_MS) {
        baton = null
        trail.length = 0
      }
      const levels = session.audioSnapshot.levels
      const ring = (now - ringAt) / RING_MS
      drawMotion(ctx, c.width, c.height, track, { sounding: playing && track ? track.at(session.livePosition) : [], levels, ring: ring >= 0 && ring < 1 ? ring : null, baton, trail })
    }
    const loop = (now: number) => {
      raf = 0
      const busy = playing || now - ringAt < RING_MS || baton !== null
      if (now - last >= (isLite() ? 62 : 30)) {
        last = now
        draw(now)
      }
      if (busy) raf = requestAnimationFrame(loop)
      else draw(now)
    }
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(loop)
    }
    const fit = () => {
      const r = host.getBoundingClientRect()
      const k = isLite() ? 1 : Math.min(1.5, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(r.width * k))
      const h = Math.max(1, Math.round(r.height * k))
      for (const el of [seats.current, c]) {
        if (el && (el.width !== w || el.height !== h)) {
          el.width = w
          el.height = h
        }
      }
      drawBase.current()
      wake()
    }
    fit()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    ro?.observe(host)
    let alive = true
    void document.fonts?.ready.then(() => alive && drawBase.current()) // the desk names need the web font
    const off = [
      session.gesture.onProcessed(({ frame }) => {
        const p = (frame.baton && frame.baton.confidence > 0.45 ? frame.baton : null) ?? (frame.right?.status === 'tracking' ? frame.right.palm : null)
        if (!p) return
        baton = palmToStage(p.x, p.y)
        handAt = performance.now()
        trail.push(baton)
        if (trail.length > 9) trail.shift()
        wake()
      }),
      session.store.subscribe(() => {
        const b = session.snapshot.lastBeat?.seq
        if (b !== beat) {
          beat = b
          if (b !== undefined) ringAt = performance.now()
          wake()
        }
      }),
      session.audioStore.subscribe(() => {
        const p = session.transport === 'playing'
        if (p !== playing) {
          playing = p
          wake()
        }
      }),
    ]
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      ro?.disconnect()
      off.forEach((u) => u())
    }
  }, [session, track])

  const solo = (clientX: number, clientY: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const p = place(r.width, r.height)
    const s = seatAt((clientX - r.left - p.cx) / p.R, (clientY - r.top - p.cy) / p.R)
    if (!s) return
    const on = session.mixer.state.sections[s.section].solo
    for (const x of SECTIONS) if (session.mixer.state.sections[x.id].solo) session.mixer.setSolo(x.id, false)
    if (!on) session.mixer.setSolo(s.section, true)
  }
  return (
    <div ref={box} className="relative h-full w-full cursor-pointer" onClick={(e) => solo(e.clientX, e.clientY, e.currentTarget)} title="Click a family to hear it alone">
      <canvas ref={seats} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <canvas ref={motion} data-testid="living-stage" className="absolute inset-0 h-full w-full" role="img" aria-label="The orchestra seen from above. Players light up as they sound; the line from the podium is your right hand." />
    </div>
  )
}
