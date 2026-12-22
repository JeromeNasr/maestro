import type { ReactNode } from 'react'
import { StatusTag } from './StatusTag'
import type { Provenance } from '@/analytics/types'

/**
 * One analytics figure with its provenance: Measured (counted/timed), Estimate (derived from gesture analysis), or
 * Unavailable (no data — never shown as a good or bad number).
 */
export function MetricCard({ label, value, kind, note }: { label: string; value: ReactNode | null; kind: Exclude<Provenance, 'unavailable'>; note?: string }) {
  const missing = value === null
  return (
    <div className="rounded-md bg-ink-900 p-4" data-testid={`metric-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
      <dt className="flex flex-wrap items-center gap-2 text-sm text-ivory-dim">
        {label} <StatusTag kind={missing ? 'unavailable' : kind} />
      </dt>
      <dd className="mt-1">
        <span className={`figure mt-2 block text-4xl ${missing ? 'text-ivory-mute' : ''}`}>{missing ? '—' : value}</span>
        {note && <span className="mt-1 block text-xs leading-relaxed text-ivory-mute">{note}</span>}
      </dd>
    </div>
  )
}
