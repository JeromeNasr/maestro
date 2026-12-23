import { useState } from 'react'
import type { AirSession } from '@/air/airSession'
import { LOOP_BEATS, MAX_LAYERS } from '@/air/loop'
import { useSelect } from '@/lib/store'

/** Build a piece alone: play something, let it repeat, and add the next part on top. */
export function LoopPanel({ air }: { air: AirSession }) {
  const s = useSelect(air.store, (x) => ({ layers: x.layers, rec: x.rec, beat: x.beat, snap: x.snap, loading: x.sound === 'loading', chords: x.chords }))
  const [saving, setSaving] = useState<'no' | 'busy' | 'failed'>('no')
  const full = s.layers.length >= MAX_LAYERS
  const save = async () => {
    setSaving('busy')
    try {
      const { renderLoop } = await import('@/air/loopFile')
      const url = URL.createObjectURL(await renderLoop(air.loopNotes()))
      const a = document.createElement('a')
      a.href = url
      a.download = 'my-maestro-loop.wav'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setSaving('no')
    } catch {
      setSaving('failed')
    }
  }
  const counting = s.rec === 'count'
  return (
    <section aria-labelledby="loop-h" className="mt-8 rounded-md bg-ink-900 p-5 sm:p-6" data-testid="loop" data-rec={s.rec ?? ''}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h2 id="loop-h" className="text-2xl">Be the whole orchestra</h2>
        {s.rec ? (
          <button type="button" className="btn btn-ghost" onClick={() => air.dropRecording()}>Cancel</button>
        ) : (
          <button type="button" className="btn btn-gold" disabled={full || s.loading} onClick={() => void air.record()}>{s.layers.length ? 'Record another layer' : 'Record a layer'}</button>
        )}
        {s.layers.length > 0 && !s.rec && <button type="button" className="btn btn-ghost" disabled={saving === 'busy'} onClick={() => void save()}>{saving === 'busy' ? 'Preparing the file…' : 'Save as a sound file'}</button>}
        {s.layers.length > 0 && !s.rec && <button type="button" className="textlink text-sm" onClick={() => air.clearLoop()}>Start over</button>}
        <label className="ml-auto flex items-center gap-2 text-sm text-ivory-dim"><input type="checkbox" checked={s.snap} disabled={s.rec !== null} onChange={(e) => air.setSnap(e.target.checked)} />Tidy up my rhythm</label>
      </div>

      <div className="mt-5 flex items-center gap-1.5" aria-hidden="true">
        {Array.from({ length: LOOP_BEATS }, (_, i) => (
          <span key={i} className={`h-3 flex-1 rounded-full ${!counting && s.beat === i ? (s.rec ? 'bg-strings' : 'bg-gold') : i % 4 === 0 ? 'bg-ink-600' : 'bg-ink-700'}`} />
        ))}
      </div>
      <p className="mt-4 text-ivory-dim" aria-live="polite">
        {counting ? 'Get ready. You start after four clicks.' : s.rec ? 'Recording. Play now.' : full ? 'Six layers is a full stage. Remove one to add another.' : s.layers.length ? 'Now choose another instrument, or the drums, and play along with yourself.' : 'You get four clicks, then sixteen beats to play. It repeats while you add the next part.'}
        {saving === 'failed' && ' The file could not be made. Try again.'}
      </p>
      {counting && s.beat !== null && <p key={s.beat} className="pop figure mt-2 text-5xl text-gold" aria-hidden="true">{s.beat}</p>}
      {s.layers.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {s.layers.map((l) => (
            <li key={l.key} className="flex items-center gap-3 rounded-full bg-ink-700 py-1.5 pl-4 pr-2 text-sm">
              {l.name}
              <button type="button" className="rounded-full bg-ink-600 px-3 py-1 font-semibold hover:bg-ivory hover:text-ink-950" disabled={s.rec !== null} onClick={() => air.removeLayer(l.key)}>Remove<span className="sr-only"> {l.name}</span></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
