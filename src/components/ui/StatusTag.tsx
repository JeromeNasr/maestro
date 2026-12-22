import type { ReactNode } from 'react'

type Kind = 'demo' | 'neutral' | 'measured' | 'estimate' | 'unavailable'

const STYLES: Record<Kind, string> = {
  demo: 'bg-bronze text-ink-950',
  neutral: 'bg-ink-700 text-ivory-dim',
  measured: 'bg-gold/20 text-gold-soft',
  estimate: 'bg-ivory/10 text-ivory-dim',
  unavailable: 'bg-ink-800 text-ivory-mute',
}

/** Small label: marks demo/synthetic data, measured vs estimated vs unavailable values, and neutral status. */
export function StatusTag({ kind, children }: { kind: Kind; children?: ReactNode }) {
  const label =
    children ?? { demo: 'Demo data', neutral: '', measured: 'Measured', estimate: 'Estimate', unavailable: 'Unavailable' }[kind]
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[kind]}`}>
      {label}
    </span>
  )
}

