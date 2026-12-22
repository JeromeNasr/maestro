import { FAMILY_COLOR, PAPER } from '@/lib/theme'
import { arcPath } from '@/stage/geometry'
import { Crescendo } from './Crescendo'

/** Three desks around a podium, and the name as a crescendo. */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width="34" height="19" viewBox="-100 -100 200 106" aria-hidden="true">
        <path d={arcPath(0.28, 0.6, -178, -72)} fill={FAMILY_COLOR.strings} />
        <path d={arcPath(0.28, 0.6, -66, -2)} fill={FAMILY_COLOR.woodwinds} />
        <path d={arcPath(0.68, 1, -150, -30)} fill={FAMILY_COLOR.brass} />
        <path d={arcPath(0, 0.17, -180, 0)} fill={PAPER} />
      </svg>
      <span className="font-display text-[1.35rem] leading-none"><Crescendo text="Maestro" from={0.1} /></span>
    </span>
  )
}
