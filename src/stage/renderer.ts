import type { InstrumentId } from '@/audio/instruments'
import { FAMILY_COLOR, FAMILY_REST, PAPER, VELVET_DEEP } from '@/lib/theme'
import type { SectionId } from '@/orchestra/sections'
import { noteCell, RAD, SEATS, type Seat } from './geometry'
import type { NoteTrack, Sounding } from './noteTrack'

export interface StageFrame {
  sounding: readonly Sounding[]
  /** 0–1 loudness of each family, from the real audio output. */
  levels: Record<SectionId, number>
  /** 0–1 progress of the ring the last beat sent out, or null. */
  ring: number | null
  /** Right hand / baton tip in stage units, or null. */
  baton: { x: number; y: number } | null
  trail: readonly { x: number; y: number }[]
}
export interface Placement { cx: number; cy: number; R: number }

/** Largest half-disc that fits, podium at the bottom centre. */
export function place(w: number, h: number): Placement {
  const R = Math.min(w / 2 - 4, h * 0.93)
  return { cx: w / 2, cy: h * 0.965, R }
}

const LABEL: Partial<Record<InstrumentId, string>> = { violins: 'violins I', violins2: 'violins II', violas: 'violas', cellos: 'cellos', basses: 'basses', flutes: 'flutes', oboes: 'oboes', clarinets: 'clarinets', bassoons: 'bassoons', horns: 'horns', trumpets: 'trumpets', trombones: 'trombones', timpani: 'timpani', tuba: 'tuba' }

function wedge(ctx: CanvasRenderingContext2D, p: Placement, r0: number, r1: number, a0: number, a1: number) {
  ctx.beginPath()
  ctx.arc(p.cx, p.cy, r1 * p.R, a0 * RAD, a1 * RAD)
  ctx.arc(p.cx, p.cy, r0 * p.R, a1 * RAD, a0 * RAD, true)
  ctx.closePath()
  ctx.fill()
}

/** The resting orchestra. Drawn once per size/mix/piece onto its own canvas, which the browser then just keeps on screen. */
export function drawSeats(ctx: CanvasRenderingContext2D, w: number, h: number, s: { silent: (s: Seat) => boolean; held: SectionId | null; plays: (id: InstrumentId) => boolean }) {
  const p = place(w, h)
  ctx.clearRect(0, 0, w, h)
  for (const seat of SEATS) {
    const off = s.silent(seat) || !s.plays(seat.id)
    ctx.fillStyle = off ? VELVET_DEEP : FAMILY_REST[seat.section]
    wedge(ctx, p, seat.r0, seat.r1, seat.a0, seat.a1)
    if (s.held === seat.section) {
      ctx.strokeStyle = PAPER
      ctx.lineWidth = Math.max(1.5, p.R * 0.006)
      ctx.stroke()
    }
    const text = LABEL[seat.id]
    if (!text || p.R < 230) continue
    const mid = (seat.a0 + seat.a1) / 2
    const r = seat.r0 + (seat.r1 - seat.r0) * 0.16
    ctx.save()
    ctx.translate(p.cx + r * p.R * Math.cos(mid * RAD), p.cy + r * p.R * Math.sin(mid * RAD))
    ctx.rotate((mid + 90) * RAD)
    ctx.fillStyle = off ? 'rgba(255,241,236,.35)' : 'rgba(255,241,236,.8)'
    ctx.font = `500 ${Math.round(p.R * 0.034)}px "Familjen Grotesk", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.fillText(text, 0, 0)
    ctx.restore()
  }
  // the podium
  ctx.fillStyle = PAPER
  ctx.beginPath()
  ctx.arc(p.cx, p.cy, p.R * 0.05, Math.PI, 0)
  ctx.fill()
}

/** What moves: notes as they sound, the ring sent out by a beat, and the baton. Only flat fills, so it is cheap without a GPU. */
export function drawMotion(ctx: CanvasRenderingContext2D, w: number, h: number, track: NoteTrack | null, f: StageFrame) {
  const p = place(w, h)
  ctx.clearRect(0, 0, w, h)
  if (track) {
    for (const n of f.sounding) {
      const seat = SEATS.find((s) => s.id === n.id)
      if (!seat) continue
      const level = f.levels[seat.section]
      if (level < 0.015) continue // muted or faded away: nobody lights up without a sound
      const [lo, hi] = track.rangeOf(n.id)
      const [a0, a1] = noteCell(seat, n.midi, lo, hi)
      const depth = seat.r1 - seat.r0
      const attack = Math.max(0, 1 - n.age * 3) // a short push outwards as the note is struck
      const fill = 0.35 + 0.65 * Math.min(1, level * (0.6 + n.velocity * 0.7))
      ctx.fillStyle = FAMILY_COLOR[seat.section]
      // the inner third of a desk belongs to its name
      const inner = LABEL[seat.id] && p.R >= 230 ? 0.36 : 0
      const room = depth * (1 - inner)
      const pad = (room * (1 - fill)) / 2
      wedge(ctx, p, seat.r0 + depth * inner + pad, seat.r1 - pad + attack * 0.018, a0, a1)
    }
  }
  if (f.ring !== null && f.ring < 1) {
    ctx.strokeStyle = PAPER
    ctx.globalAlpha = 1 - f.ring
    ctx.lineWidth = Math.max(1.5, p.R * 0.008)
    ctx.beginPath()
    ctx.arc(p.cx, p.cy, (0.08 + 0.9 * (1 - (1 - f.ring) ** 2)) * p.R, Math.PI, 0)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (f.baton) {
    const at = (q: { x: number; y: number }): [number, number] => [p.cx + q.x * p.R, p.cy + q.y * p.R]
    if (f.trail.length > 1) {
      ctx.strokeStyle = 'rgba(255,241,236,.45)'
      ctx.lineWidth = Math.max(1.5, p.R * 0.007)
      ctx.lineJoin = 'round'
      ctx.beginPath()
      f.trail.forEach((q, i) => (i ? ctx.lineTo(...at(q)) : ctx.moveTo(...at(q))))
      ctx.stroke()
    }
    const [x, y] = at(f.baton)
    ctx.strokeStyle = PAPER
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(2, p.R * 0.011)
    ctx.beginPath()
    ctx.moveTo(p.cx, p.cy - p.R * 0.03)
    ctx.lineTo(x, y)
    ctx.stroke()
    ctx.fillStyle = PAPER
    ctx.beginPath()
    ctx.arc(x, y, Math.max(3, p.R * 0.016), 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Where a palm in the camera picture (0–1, mirrored) points on the stage: a cone in front of the podium. */
export const palmToStage = (x: number, y: number) => ({ x: (x - 0.5) * 0.9, y: -0.08 - (1 - Math.max(0, Math.min(1, y))) * 0.62 })
