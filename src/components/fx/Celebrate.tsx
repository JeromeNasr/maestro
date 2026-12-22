import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { FAMILY_COLOR } from '@/lib/theme'

const COLORS = Object.values(FAMILY_COLOR)
/** "Bravo!" with a fan of coloured arcs thrown outwards — shown for a moment when something is achieved. */
export function Celebrate({ show, label = 'Bravo!', onDone }: { show: boolean; label?: string; onDone?: () => void }) {
  useEffect(() => {
    if (!show || !onDone) return
    const t = setTimeout(onDone, 2200)
    return () => clearTimeout(t)
  }, [show, onDone])
  if (!show) return null
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden" role="status" aria-live="polite">
      <div className="absolute left-1/2 top-1/2" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <span key={i} className="burst" style={{ ['--a' as string]: `${i * 20}deg`, ['--r' as string]: `${170 + (i % 3) * 60}px`, ['--d' as string]: `${(i % 3) * 0.05}s` }}>
            <svg width="44" height="16" viewBox="-22 0 44 16" className="-ml-[22px]"><path d="M-22 12A60 60 0 0 1 22 12L19 16A54 54 0 0 0 -19 16Z" fill={COLORS[i % 4]} /></svg>
          </span>
        ))}
      </div>
      <p className="bravo rounded-full bg-gold px-8 py-4 font-display text-4xl font-black text-ink-950" style={{ fontStretch: '130%' }}>{label}</p>
    </div>,
    document.body,
  )
}
