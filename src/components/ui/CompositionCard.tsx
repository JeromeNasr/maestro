import type { Composition } from '@/library/types'
import { formatDuration } from '@/library/compositions'
import { CompositionArt } from './CompositionArt'

/** Short, honest badge for the licence of the MIDI arrangement. */
export function licenseBadge(lic: string): string {
  if (/^CC0/i.test(lic)) return 'Original, CC0'
  if (/ShareAlike/i.test(lic)) return 'CC BY-SA 3.0'
  if (/Attribution/i.test(lic)) return 'CC BY 3.0'
  if (/Public Domain/i.test(lic)) return 'Public domain'
  return lic
}

interface Props {
  composition: Composition
  selected?: boolean
  onSelect?: (id: string) => void
}

/** One entry of the programme. */
export function CompositionCard({ composition: c, selected = false, onSelect }: Props) {
  const available = c.status === 'available'
  const facts = [c.composer, c.period, c.meter ?? c.timeSignature, c.difficulty, formatDuration(c.durationSec)].filter(Boolean)
  return (
    <article className={`grid grid-cols-[5rem_1fr] gap-x-5 gap-y-4 rounded-md p-4 sm:grid-cols-[8rem_1fr] sm:gap-x-7 lg:grid-cols-[8rem_1fr_auto] ${selected ? 'bg-ink-700' : 'bg-ink-900'} ${available ? '' : 'opacity-80'}`} aria-label={c.title}>
      <div className={`aspect-square overflow-hidden rounded-sm ${available ? '' : 'grayscale'}`}><CompositionArt id={c.id} /></div>
      <div className="min-w-0">
        <h3 className="wrap-any text-xl sm:text-2xl">{c.title}</h3>
        <ul className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-ivory-dim">{facts.map((x, i) => <li key={i}>{x}</li>)}</ul>
        <p className="mt-3 max-w-2xl text-ivory-dim">{c.description}</p>
        {!available && c.pendingReason && <p className="mt-3 max-w-2xl text-sm text-ivory-mute">{c.pendingReason}</p>}
        {available && c.midiLicense && (
          <details className="mt-3 text-sm text-ivory-dim">
            <summary className="hover:text-ivory">Source &amp; licence: {licenseBadge(c.midiLicense.license)}</summary>
            <div className="mt-2 max-w-2xl wrap-any space-y-1">
              <p>{c.midiLicense.license}</p>
              <p>{c.midiLicense.source}</p>
              {c.midiLicense.attribution && <p>{c.midiLicense.attribution}</p>}
              {c.midiLicense.notes && <p>{c.midiLicense.notes}</p>}
              {c.midiLicense.licenseUrl && <p><a className="textlink" href={c.midiLicense.licenseUrl} target="_blank" rel="noreferrer noopener">Licence text</a></p>}
            </div>
          </details>
        )}
      </div>
      {onSelect && (
        <div className="col-start-2 lg:col-start-3 lg:self-center">
          <button className={`btn whitespace-nowrap ${available && !selected ? 'btn-gold' : 'btn-ghost'}`} disabled={!available} aria-pressed={selected} onClick={() => onSelect(c.id)}>
            {!available ? 'Not yet available' : selected ? 'Selected' : 'Select for studio'}
          </button>
        </div>
      )}
    </article>
  )
}
