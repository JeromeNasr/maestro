import { FAMILY_COLOR, FAMILY_REST, PAPER, PAPER_DIM, VELVET } from '@/lib/theme'
import { quartersPerBeat } from '@/conducting/conductorBridge'
import { getComposition } from '@/library/compositions'
import { formatSeconds, pct, sourceLabel } from './metrics'
import type { SessionRecord } from './types'

export interface CardLine { label: string; value: string; note: 'measured' | 'estimate' }

/**
 * The figures printed on the poster. Same honesty as the summary: only what was really recorded, each tagged as measured
 * or an estimate; with no hands tracked there is nothing but the playing time, never a made-up score.
 */
export function cardLines(r: SessionRecord): CardLine[] {
  const lines: CardLine[] = [{ label: 'Played', value: formatSeconds(r.playingSec), note: 'measured' }]
  if (r.source === 'none') return lines
  lines.push({ label: 'Beats detected', value: String(r.beats.accepted), note: 'measured' })
  if (r.tempo.averageBpm !== null) lines.push({ label: 'Average tempo', value: `${Math.round(r.tempo.averageBpm)} BPM`, note: 'estimate' })
  if (r.tempo.consistency !== null) lines.push({ label: 'Tempo consistency', value: `${pct(r.tempo.consistency)}%`, note: 'estimate' })
  return lines
}

export const cardTitle = (r: SessionRecord) => r.compositionTitle
export const cardSubtitle = (r: SessionRecord) => `${r.completed ? 'Played to the end' : 'Stopped early'}, ${sourceLabel(r.source)}`

export interface Ray { /** degrees, −180 (start of the piece, left) to 0 (end, right) */ a0: number; a1: number; reach: number; depth: number; pace: 'faster' | 'as written' | 'slower' }

/**
 * The picture itself, computed from the recording alone: the performance runs from left to right around the podium. A ray reaches
 * further out when the music was conducted faster than written, is thicker when it was louder, and takes its colour from the pace.
 */
export function rays(r: SessionRecord): Ray[] {
  const s = r.tempo.series
  if (r.source === 'none' || s.length === 0) return []
  const end = Math.max(r.playingSec, s[s.length - 1][0] + 0.5)
  // a 4/4 piece can be conducted in two: then each beat of the hand is two written beats
  const written = getComposition(r.compositionId)?.timeSignature ?? r.timeSignature
  const perBeat = r.referenceBpm / quartersPerBeat(written, r.timeSignature)
  return s.map(([t, bpm], i) => {
    const next = i + 1 < s.length ? s[i + 1][0] : end
    const ratio = Math.max(0.6, Math.min(1.4, bpm / perBeat))
    const level = r.tempo.levels?.[i] ?? 0.5
    return { a0: -180 + (Math.min(t, end) / end) * 180, a1: -180 + (Math.min(next, end) / end) * 180, reach: (ratio - 0.6) / 0.8, depth: level, pace: ratio > 1.04 ? 'faster' : ratio < 0.96 ? 'slower' : 'as written' }
  })
}

const PACE_COLOR: Record<Ray['pace'], string> = { faster: FAMILY_COLOR.strings, 'as written': FAMILY_COLOR.brass, slower: FAMILY_COLOR.woodwinds }
const RAD = Math.PI / 180

/** Draw the poster (1080×1350) onto any 2D context. Pure drawing, no DOM, so it can be tested with a recording context. */
export function drawPoster(ctx: CanvasRenderingContext2D, r: SessionRecord, w = 1080, h = 1350): void {
  const face = (weight: number, size: number, stretch: CanvasFontStretch = 'normal') => {
    ctx.font = `${weight} ${size}px Anybody, Arial, sans-serif`
    ctx.fontStretch = stretch
  }
  ctx.fillStyle = VELVET
  ctx.fillRect(0, 0, w, h)
  const m = 72
  // title, broken over at most three lines
  ctx.fillStyle = PAPER
  ctx.textAlign = 'left'
  face(850, 104, 'expanded')
  const words = cardTitle(r).split(' ')
  const lines: string[] = []
  let line = ''
  for (const x of words) {
    const next = line ? `${line} ${x}` : x
    if (line && (ctx.measureText(next)?.width ?? 0) > w - 2 * m) {
      lines.push(line)
      line = x
    } else line = next
  }
  lines.push(line)
  if (lines.length > 3) lines.splice(3, lines.length, `${lines.splice(2, 1)[0]}…`)
  lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, m, 160 + i * 106))

  // the picture
  const cx = w / 2
  const cy = 1010
  const R = 468
  const base = 0.3
  const wedge = (r0: number, r1: number, a0: number, a1: number, c: string) => {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.arc(cx, cy, r1 * R, a0 * RAD, a1 * RAD)
    ctx.arc(cx, cy, r0 * R, a1 * RAD, a0 * RAD, true)
    ctx.closePath()
    ctx.fill()
  }
  const list = rays(r)
  if (list.length) {
    for (const x of list) {
      const gap = Math.min(0.35, (x.a1 - x.a0) * 0.12)
      const mid = base + 0.06 + x.reach * 0.52
      const half = 0.03 + x.depth * 0.09
      wedge(base - 0.06, mid - half - 0.012, x.a0 + gap, x.a1 - gap, FAMILY_REST.percussion)
      wedge(Math.max(base - 0.06, mid - half), mid + half, x.a0 + gap, x.a1 - gap, PACE_COLOR[x.pace])
    }
  } else {
    wedge(0.5, 0.62, -180, 0, FAMILY_REST.percussion)
  }
  ctx.fillStyle = PAPER
  ctx.beginPath()
  ctx.arc(cx, cy, R * 0.12, Math.PI, 0)
  ctx.fill()

  const small = (text: string, x: number, y: number, size = 25, color = PAPER_DIM) => {
    ctx.font = `500 ${size}px "Familjen Grotesk", system-ui, sans-serif`
    ctx.fontStretch = 'normal'
    ctx.fillStyle = color
    ctx.fillText(text, x, y)
  }
  small(list.length ? 'Left to right: the performance. Further out is faster, thicker is louder.' : 'No hands were tracked, so there is no conducting to draw.', m, 1062)
  if (list.length) {
    let x = m
    for (const p of ['slower', 'as written', 'faster'] as const) {
      ctx.fillStyle = PACE_COLOR[p]
      ctx.fillRect(x, 1082, 26, 16)
      small(p, x + 36, 1098, 23)
      x += 60 + p.length * 13
    }
  }
  cardLines(r).forEach((l, i) => {
    const x = m + i * 240
    ctx.fillStyle = PAPER
    face(750, 44)
    ctx.fillText(l.value, x, 1190)
    small(l.label, x, 1222, 23)
    if (l.note === 'estimate') small('(estimate)', x, 1248, 20)
  })
  small(`${cardSubtitle(r)}, ${new Date(r.startedAt).toLocaleDateString()}. Made with MAESTRO.`, m, 1302, 22)
}

export async function renderPoster(r: SessionRecord): Promise<Blob | null> {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 1080
  c.height = 1350
  const ctx = c.getContext('2d')
  if (!ctx) return null
  await Promise.all([document.fonts?.load('850 104px Anybody'), document.fonts?.load('500 25px "Familjen Grotesk"')]).catch(() => {}) // without them the system font is used
  drawPoster(ctx, r)
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'))
}

/** Share the poster with the browser's share sheet when it can share files, otherwise download it. Returns what happened. */
export async function sharePoster(r: SessionRecord): Promise<'shared' | 'downloaded' | 'failed'> {
  const blob = await renderPoster(r)
  if (!blob) return 'failed'
  const file = new File([blob], 'maestro-performance.png', { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  // the share sheet suits phones; on a computer people expect a file
  if (window.matchMedia?.('(pointer: coarse)').matches && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: `${cardTitle(r)} — MAESTRO` })
      return 'shared'
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') return 'failed' // the user closed the share sheet
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}
