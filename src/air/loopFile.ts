import { InstrumentPreview } from '@/audio/instrumentPreview'
import { due, LOOP_SEC, type LoopNote } from './loop'

/** 16-bit stereo WAV: plays everywhere, needs no encoder. */
export function toWav(channels: readonly Float32Array[], rate: number): ArrayBuffer {
  const frames = channels[0].length
  const bytes = frames * channels.length * 2
  const v = new DataView(new ArrayBuffer(44 + bytes))
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels.length, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * channels.length * 2, true); v.setUint16(32, channels.length * 2, true); v.setUint16(34, 16, true)
  text(36, 'data'); v.setUint32(40, bytes, true)
  let at = 44
  for (let i = 0; i < frames; i++) for (const ch of channels) { v.setInt16(at, Math.max(-1, Math.min(1, ch[i])) * 32767, true); at += 2 }
  return v.buffer as ArrayBuffer
}

/** The loop played twice and left to ring, rendered on this computer from the same recordings. */
export async function renderLoop(notes: readonly LoopNote[]): Promise<Blob> {
  const rate = 44_100
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * (LOOP_SEC * 2 + 1.5)), rate)
  const p = new InstrumentPreview({ contextFactory: () => ctx as unknown as AudioContext })
  await Promise.all([...new Set(notes.map((n) => n.id))].map((id) => p.load(id)))
  for (const { note: n, when } of due(notes, 0, 0, LOOP_SEC * 2)) sound(p, n, when)
  const b = await ctx.startRendering()
  p.close()
  return new Blob([toWav([b.getChannelData(0), b.getChannelData(1)], rate)], { type: 'audio/wav' })
}

/** One written-down note, sounded the way it was played. */
export function sound(p: InstrumentPreview, n: LoopNote, when: number) {
  if (n.hit) p.note(n.id, n.midi, when, n.seconds, n.level, 0.9)
  else p.note(n.id, n.midi, when, n.seconds, 0.7, n.level / 0.55)
}
