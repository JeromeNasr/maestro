import { useState } from 'react'
import { tuneLayer } from '@/air/orchestrate'
import { saveFile } from '@/lib/saveFile'
import { useNavigate } from '@/lib/router'
import { selectComposition } from '@/library/selection'
import type { AirSession } from '@/air/airSession'
import { LOOP_BEATS, MAX_LAYERS, type Layer } from '@/air/loop'
import { useSelect } from '@/lib/store'

/** Build a piece alone: play something, let it repeat, and add the next part on top. */
export function LoopPanel({ air }: { air: AirSession }) {
  const s = useSelect(air.store, (x) => ({ layers: x.layers, looping: x.looping, rec: x.rec, beat: x.beat, snap: x.snap, loading: x.sound === 'loading', chords: x.chords }))
  const [saving, setSaving] = useState<'no' | 'busy' | 'failed'>('no')
  const [taken, setTaken] = useState<readonly Layer[] | null>(null)
  const full = s.layers.length >= MAX_LAYERS
  const save = async () => {
    setSaving('busy')
    try {
      const { renderLoop } = await import('@/air/loopFile')
      saveFile(await renderLoop(air.loopNotes()), 'my-maestro-loop.wav')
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
        {s.layers.length > 0 && !s.rec && <button type="button" className="btn btn-ghost" disabled={s.loading} onClick={() => void air.loop(!s.looping)}>{s.looping ? 'Stop the loop' : 'Play the loop'}</button>}
        {s.layers.length > 0 && !s.rec && <button type="button" className="btn btn-ghost" disabled={saving === 'busy'} onClick={() => void save()}>{saving === 'busy' ? 'Preparing the file…' : 'Save as a sound file'}</button>}
        {s.layers.length > 0 && !s.rec && <button type="button" className="textlink text-sm" onClick={() => { setTaken(s.layers); air.clearLoop() }}>Start over</button>}
        {taken && s.layers.length === 0 && !s.rec && <button type="button" className="textlink text-sm" onClick={() => { air.bringBack(taken); setTaken(null) }}>Bring my loop back</button>}
        <label className="ml-auto flex items-center gap-2 text-sm text-ivory-dim"><input type="checkbox" checked={s.snap} disabled={s.rec !== null} onChange={(e) => air.setSnap(e.target.checked)} />Tidy up my rhythm</label>
      </div>

      <div className="mt-5 flex items-center gap-1.5" aria-hidden="true">
        {Array.from({ length: LOOP_BEATS }, (_, i) => (
          <span key={i} className={`h-3 flex-1 rounded-full ${!counting && s.beat === i ? (s.rec ? 'bg-strings' : 'bg-gold') : i % 4 === 0 ? 'bg-ink-600' : 'bg-ink-700'}`} />
        ))}
      </div>
      <p className="mt-4 text-ivory-dim" aria-live="polite">
        {counting ? 'Get ready. You start after four clicks.' : s.rec ? 'Recording. Play now.' : full ? 'Six layers is a full stage. Remove one to add another.' : s.layers.length ? (s.looping ? 'Now choose another instrument, or the drums, and play along with yourself.' : 'Your loop is kept on this computer.') : 'You get four clicks, then sixteen beats to play. It repeats while you add the next part.'}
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
      {s.layers.length > 0 && !s.rec && <Conduct air={air} layers={s.layers} />}
    </section>
  )
}

/** From one hand in the air to a whole orchestra: the melody is arranged and waits in the Studio. */
function Conduct({ air, layers }: { air: AirSession; layers: readonly Layer[] }) {
  const go = useNavigate()
  const [chosen, setChosen] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const tunes = layers.filter((l) => tuneLayer([l]) === 0)
  const best = layers[tuneLayer(layers)]
  const tune = tunes.find((l) => l.key === chosen) ?? best
  if (!tune) return <p className="mt-6 max-w-2xl text-sm text-ivory-dim">Record a melody of three notes or more, and the whole orchestra can learn it for you to conduct.</p>
  const arrange = async () => {
    setFailed(false)
    try {
      const { addMelody } = await import('@/library/userPiece')
      const piece = await addMelody(tune.notes, layers.flatMap((l) => l.notes.filter((n) => n.hit)))
      void air.loop(false)
      selectComposition(piece.id)
      go('/studio')
    } catch {
      setFailed(true)
    }
  }
  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-md bg-gold p-4 text-ink-950 sm:p-5">
      <p className="min-w-0 max-w-xl flex-1 basis-64 font-medium"><strong className="block font-display text-xl font-black">Now conduct it</strong>The whole orchestra learns your melody: a flute first, then violins, cellos, horns, and everybody at the end.</p>
      {tunes.length > 1 && (
        <label className="text-sm font-medium">
          The melody is
          <select value={tune.key} onChange={(e) => setChosen(Number(e.target.value))} className="field ml-2 px-3 py-2 !text-ivory">
            {tunes.map((l) => <option key={l.key} value={l.key}>{layers.indexOf(l) + 1}. {l.name}</option>)}
          </select>
        </label>
      )}
      <button type="button" className="btn bg-ink-950 text-ivory hover:bg-ink-700" onClick={() => void arrange()}>Give it to the orchestra</button>
      {failed && <p role="alert" className="w-full text-sm font-medium">That did not work. Check your connection and try again.</p>}
    </div>
  )
}
