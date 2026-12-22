import { useEffect, useRef } from 'react'
import type { ConductingSession } from '@/conducting/conductingSession'
import { FAMILY_COLOR } from '@/lib/theme'
import type { SectionId } from '@/orchestra/sections'

/** Measured output level of one family. Written straight to the page, without a React render for every reading. */
export function LevelMeter({ session, id, label }: { session: ConductingSession; id: SectionId; label: string }) {
  const meter = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let shown = -1
    const update = () => {
      const v = Math.round(session.audioSnapshot.levels[id] * 100) / 100
      const el = meter.current
      if (v === shown || !el) return
      shown = v
      el.setAttribute('aria-valuenow', String(v))
      ;(el.firstElementChild as HTMLElement).style.transform = `scaleX(${v})`
    }
    update()
    return session.audioStore.subscribe(update)
  }, [session, id])
  return (
    <div ref={meter} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700" role="meter" aria-label={`${label} output level`} aria-valuemin={0} aria-valuemax={1} aria-valuenow={0}>
      <div className="bar h-full w-full" style={{ background: FAMILY_COLOR[id], transform: 'scaleX(0)' }} />
    </div>
  )
}
