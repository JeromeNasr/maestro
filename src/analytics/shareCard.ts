import { formatSeconds, pct, sourceLabel } from './metrics'
import type { SessionRecord } from './types'

export interface CardLine { label: string; value: string; note: 'measured' | 'estimate' }

/**
 * The figures that go on a shareable card. Same honesty as the summary: only what was really recorded, each tagged as measured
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
export const cardSubtitle = (r: SessionRecord) => `${r.completed ? 'Played to the end' : 'Stopped early'} · ${sourceLabel(r.source)}`

/** Draw the card (1200×630) onto any 2D context. Pure drawing, no DOM, so it can be tested with a recording context. */
export function drawCard(ctx: CanvasRenderingContext2D, r: SessionRecord, w = 1200, h = 630): void {
  ctx.fillStyle = '#0b0a09'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = 'rgba(196,163,90,.55)'
  ctx.lineWidth = 2
  ctx.strokeRect(24, 24, w - 48, h - 48)
  ctx.fillStyle = '#c4a35a'
  ctx.font = '600 22px Georgia, serif'
  ctx.fillText('M A E S T R O', 72, 92)
  ctx.fillStyle = '#f3ecdc'
  ctx.font = 'italic 64px Georgia, serif'
  const title = cardTitle(r)
  ctx.fillText(title.length > 28 ? `${title.slice(0, 27)}…` : title, 72, 190)
  ctx.fillStyle = '#b8b0a0'
  ctx.font = '26px system-ui, sans-serif'
  ctx.fillText(cardSubtitle(r), 72, 240)
  const lines = cardLines(r)
  lines.forEach((l, i) => {
    const x = 72 + (i % 2) * 520
    const y = 340 + Math.floor(i / 2) * 120
    ctx.fillStyle = '#f3ecdc'
    ctx.font = '600 52px system-ui, sans-serif'
    ctx.fillText(l.value, x, y)
    ctx.fillStyle = '#8f887a'
    ctx.font = '22px system-ui, sans-serif'
    ctx.fillText(`${l.label}${l.note === 'estimate' ? ' (estimate)' : ''}`, x, y + 34)
  })
  ctx.fillStyle = '#8f887a'
  ctx.font = '20px system-ui, sans-serif'
  ctx.fillText(`${new Date(r.startedAt).toLocaleDateString()} · conducted with hand tracking in the browser`, 72, h - 56)
}

export function renderCard(r: SessionRecord): Promise<Blob | null> {
  if (typeof document === 'undefined') return Promise.resolve(null)
  const c = document.createElement('canvas')
  c.width = 1200
  c.height = 630
  const ctx = c.getContext('2d')
  if (!ctx) return Promise.resolve(null)
  drawCard(ctx, r)
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'))
}

/** Share the card with the browser's share sheet when it can share files, otherwise download it. Returns what happened. */
export async function shareCard(r: SessionRecord): Promise<'shared' | 'downloaded' | 'failed'> {
  const blob = await renderCard(r)
  if (!blob) return 'failed'
  const file = new File([blob], 'maestro-performance.png', { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  try {
    if (nav.canShare?.({ files: [file] }) && nav.share) {
      await nav.share({ files: [file], title: `${cardTitle(r)} — MAESTRO` })
      return 'shared'
    }
  } catch (e) {
    if ((e as { name?: string }).name === 'AbortError') return 'failed' // the user closed the share sheet
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}
