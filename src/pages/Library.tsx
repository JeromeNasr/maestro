import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { COMPOSITIONS, getComposition, searchCompositions } from '@/library/compositions'
import { selectComposition, selectedCompositionId } from '@/library/selection'
import { useStore } from '@/lib/store'
import { DEFAULT_COMPOSITION_ID } from '@/library/compositions'
import { addUserPiece, isUserPiece, removeUserPiece, userCompositions, UserPieceError } from '@/library/userPiece'
import { CompositionCard } from '@/components/ui/CompositionCard'

export function Library() {
  const [query, setQuery] = useState('')
  const selectedId = useStore(selectedCompositionId)
  const mine = useStore(userCompositions)
  const results = useMemo(() => searchCompositions(query, [...mine, ...COMPOSITIONS]), [query, mine])
  const selected = getComposition(selectedId)

  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
      <p className="eyebrow">Composition library</p>
      <h1 className="mt-3 text-5xl">Choose your repertoire</h1>
      <p className="mt-4 max-w-2xl text-ivory-dim">
        Every piece here has a licence we have checked, shown under “Source & licence”. The two famous ones still missing are listed at the end with the reason.
      </p>

      <div className="mt-10 flex flex-col gap-4 border-y hairline py-5 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex-1 sm:max-w-md">
          <span className="sr-only">Search compositions</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, composer, period, meter…"
            className="w-full rounded-sm border border-ivory/15 bg-ink-900 px-4 py-2.5 text-sm text-ivory placeholder:text-ivory-mute"
          />
        </label>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-ivory-dim" data-testid="selection-summary">
            Selected: <span className="text-gold-soft">{selected?.title ?? 'none'}</span>
          </span>
          <Link to="/studio" className="btn btn-gold whitespace-nowrap !py-2">Open studio</Link>
        </div>
      </div>

      <p className="mt-4 text-xs text-ivory-mute" aria-live="polite">
        {results.length} of {COMPOSITIONS.length + mine.length} compositions
      </p>

      <OwnFile />

      {results.length === 0 ? (
        <p className="py-20 text-center text-ivory-dim">No compositions match “{query}”.</p>
      ) : (
        <div className="mt-4 border-b hairline">
          {results.map((c, i) => (
            <CompositionCard key={c.id} number={i + 1} composition={c} selected={c.id === selectedId} onSelect={selectComposition} />
          ))}
        </div>
      )}
    </section>
  )
}

/** Load a MIDI file from the device. It is parsed in this tab; nothing is uploaded. */
function OwnFile() {
  const input = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const mine = useStore(userCompositions)
  const pick = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      const c = await addUserPiece(file)
      selectComposition(c.id)
      setMsg(`Loaded “${c.title}” and selected it. Open the studio to conduct it.`)
    } catch (e) {
      setMsg(e instanceof UserPieceError ? e.message : 'That file could not be loaded.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 border border-dashed border-ivory/20 p-4 text-sm" data-testid="own-file">
      <button type="button" className="btn btn-ghost !py-2" disabled={busy} onClick={() => input.current?.click()}>Conduct your own MIDI file</button>
      <input ref={input} type="file" accept=".mid,.midi,audio/midi,audio/x-midi" className="sr-only" aria-label="MIDI file" onChange={(e) => void pick(e.target.files?.[0])} />
      <span role="status" className="min-w-0 flex-1 text-ivory-mute">{msg || 'A .mid file from your device (up to 2 MB). It is read in this tab and never uploaded; make sure you may use it.'}</span>
      {mine.length > 0 && (
        <button type="button" className="text-xs text-ivory-mute underline hover:text-gold-soft" onClick={() => { mine.forEach((c) => removeUserPiece(c.id)); if (isUserPiece(selectedCompositionId.get())) selectComposition(DEFAULT_COMPOSITION_ID) }}>Remove my files</button>
      )}
    </div>
  )
}
