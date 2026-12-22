import { useEffect, useRef } from 'react'
import { TEACHING_PATTERNS } from '@/academy/patternGeometry'
import type { TimeSignature } from '@/config/gestureConfig'
import { isLite } from '@/lib/perf'
import type { GestureInput } from '@/conducting/gestureInput'

interface Pt { x: number; y: number; t: number }
const TRAIL_MS = 1800
const GOLD = '255,200,61'
const TRAIL_STYLE = [0.2, 0.45, 0.7, 1].map((a) => `rgba(${GOLD},${a})`)
const FONT = '11px "Familjen Grotesk", sans-serif'
const FONT_SMALL = '600 8px "Familjen Grotesk", sans-serif'

/**
 * Conducting trajectory: the right palm's recent path (auto-scaled to its own range so it fills the box), a faint
 * ghost of the expected pattern, and a marker at every detected beat. Draws straight from the processed-frame stream
 * (no React state per frame).
 */
export function TrajectoryCanvas({ input, timeSignature }: { input: GestureInput; timeSignature: TimeSignature }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const ts = useRef(timeSignature)
  useEffect(() => {
    ts.current = timeSignature
  }, [timeSignature])

  useEffect(() => {
    const canvas = ref.current
    const trail: Pt[] = []
    const beats: (Pt & { n: number })[] = []
    let drawn = -Infinity
    let box = { x0: 0.45, x1: 0.95, y0: 0.2, y1: 0.8 }
    const unsub = input.onProcessed(({ frame, events, snapshot }) => {
      const c = ref.current
      const ctx = c?.getContext('2d')
      if (!c || !ctx) return
      const t = frame.timestampMs
      const h = frame.right
      if (h && h.status === 'tracking') trail.push({ x: h.palm.x, y: h.palm.y, t })
      while (trail.length && t - trail[0].t > TRAIL_MS) trail.shift()
      for (const e of events) if (e.type === 'beat' && trail.length) beats.push({ ...trail[trail.length - 1], t, n: e.beatInBar })
      while (beats.length && t - beats[0].t > TRAIL_MS * 1.5) beats.shift()
      if (trail.length > 4) {
        const xs = trail.map((p) => p.x)
        const ys = trail.map((p) => p.y)
        const pad = 0.04
        const tx = { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad }
        const k = 0.08 // slow auto-zoom so the picture is stable
        box = { x0: box.x0 + k * (tx.x0 - box.x0), x1: box.x1 + k * (tx.x1 - box.x1), y0: box.y0 + k * (tx.y0 - box.y0), y1: box.y1 + k * (tx.y1 - box.y1) }
      }
      // 20 pictures a second (12 in Lite) are plenty for a path; every point and beat is still in it
      if (!events.length && t - drawn < (isLite() ? 80 : 45)) return
      drawn = t
      const W = c.width
      const H = c.height
      const sx = (x: number) => ((x - box.x0) / Math.max(0.15, box.x1 - box.x0)) * (W - 24) + 12
      const sy = (y: number) => ((y - box.y0) / Math.max(0.15, box.y1 - box.y0)) * (H - 24) + 12
      ctx.clearRect(0, 0, W, H)

      // ghost pattern
      const pat = TEACHING_PATTERNS[ts.current].ictus
      const gx = (p: { x: number }) => 24 + (p.x / 100) * (W - 48)
      const gy = (p: { y: number }) => 18 + (p.y / 100) * (H - 36)
      ctx.strokeStyle = `rgba(${GOLD},0.16)`
      ctx.font = FONT
      ctx.setLineDash([4, 5])
      ctx.beginPath()
      pat.forEach((p, i) => (i === 0 ? ctx.moveTo(gx(p), gy(p)) : ctx.lineTo(gx(p), gy(p))))
      ctx.closePath()
      ctx.stroke()
      ctx.setLineDash([])
      pat.forEach((p, i) => {
        const next = snapshot.expectedBeat === i + 1
        ctx.strokeStyle = `rgba(${GOLD},${next ? 0.9 : 0.25})`
        ctx.lineWidth = next ? 2 : 1
        ctx.beginPath()
        ctx.arc(gx(p), gy(p), next ? 9 : 6, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = `rgba(255,241,236,${next ? 0.9 : 0.35})`
        ctx.fillText(String(i + 1), gx(p) + 10, gy(p) - 8)
      })
      ctx.lineWidth = 1

      // live trail (fading)
      // four strokes of falling age instead of one per point: looks the same, costs a tenth
      ctx.lineWidth = 2.5
      ctx.lineJoin = 'round'
      const part = Math.ceil(trail.length / 4)
      for (let k = 0; k < 4 && part > 0; k++) {
        const from = k * part
        const to = Math.min(trail.length - 1, from + part)
        if (to <= from) break
        ctx.strokeStyle = TRAIL_STYLE[k]
        ctx.beginPath()
        ctx.moveTo(sx(trail[from].x), sy(trail[from].y))
        for (let i = from + 1; i <= to; i++) ctx.lineTo(sx(trail[i].x), sy(trail[i].y))
        ctx.stroke()
      }
      const last = trail.at(-1)
      if (last) {
        ctx.fillStyle = `rgb(${GOLD})`
        ctx.beginPath()
        ctx.arc(sx(last.x), sy(last.y), 4, 0, Math.PI * 2)
        ctx.fill()
      }
      if (beats.length) ctx.font = FONT_SMALL
      for (const b of beats) {
        ctx.fillStyle = 'rgba(255,241,236,0.9)'
        ctx.beginPath()
        ctx.arc(sx(b.x), sy(b.y), 5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#3a0a1e'
        ctx.textAlign = 'center'
        ctx.fillText(String(b.n), sx(b.x), sy(b.y) + 3)
        ctx.textAlign = 'start'
      }
    })
    return () => {
      unsub()
      canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [input])

  return <canvas ref={ref} width={320} height={192} role="img" aria-label="Right-hand conducting trajectory" className="h-24 w-full rounded-md bg-ink-950 sm:h-28" />
}
