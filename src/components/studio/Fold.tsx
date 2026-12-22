import { useId, useState, type ReactNode } from 'react'

/** A panel that can be closed. While closed its contents do not exist, so they cost nothing. */
export function Fold({ title, note, open: initial = false, testid, children }: { title: string; note?: ReactNode; open?: boolean; testid?: string; children: ReactNode }) {
  const [open, setOpen] = useState(initial)
  const id = useId()
  return (
    <section className="panel" aria-labelledby={id} data-testid={testid}>
      <h2 className="panel-title">
        <button type="button" id={id} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-3 rounded-md px-4 py-3 text-left hover:bg-ink-800">
          <span>{title}{note && <span className="ml-3 font-sans text-sm font-medium text-gold-soft">{note}</span>}</span>
          <svg width="14" height="9" viewBox="0 0 14 9" aria-hidden="true" className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}><path d="M1.5 1.5 7 7l5.5-5.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
        </button>
      </h2>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  )
}
