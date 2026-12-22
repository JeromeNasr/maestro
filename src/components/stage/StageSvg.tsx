import type { KeyboardEvent } from 'react'
import { instrumentLabel, type InstrumentId } from '@/audio/instruments'
import { FAMILY_COLOR, FAMILY_REST, PAPER, PAPER_DIM } from '@/lib/theme'
import type { SectionId } from '@/orchestra/sections'
import { arcPath, RAD, SEATS } from '@/stage/geometry'

/** The stage as buttons: every desk can be clicked or reached with the keyboard. `lit` desks glow in their family's colour. */
export function StageSvg({ lit, bright = null, onPick, label, verb = 'Hear the', enter = false, names = true, className = '' }: {
  lit?: ReadonlySet<InstrumentId> | null
  /** This family is shown in full colour (the others rest). 'all' colours everyone. */
  bright?: SectionId | 'all' | null
  onPick?: (id: InstrumentId) => void
  label: string
  verb?: string
  /** Play the "taking their seats" entrance once. */
  enter?: boolean
  names?: boolean
  className?: string
}) {
  return (
    <svg viewBox="-97 -97 194 103" className={`block w-full select-none ${className}`} role={onPick ? 'group' : 'img'} aria-label={label}>
      {SEATS.map((s, i) => {
        const on = lit?.has(s.id)
        const color = bright === 'all' || bright === s.section ? FAMILY_COLOR[s.section] : FAMILY_REST[s.section]
        const mid = (s.a0 + s.a1) / 2
        const r = (s.r0 + 0.045) * 100
        const small = s.a1 - s.a0 < 20
        const pick = onPick && {
          role: 'button', tabIndex: 0, 'aria-label': `${verb} ${instrumentLabel(s.id).toLowerCase()}`,
          onClick: () => onPick(s.id),
          onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(s.id) } },
        }
        return (
          <g key={s.id} {...pick} data-seat={s.id} className={`${onPick ? 'cursor-pointer hover:brightness-125 focus-visible:brightness-125' : ''}`}>
            <g className={enter ? 'seat' : undefined} style={enter ? { transformOrigin: '0px 0px', ['--d' as string]: `${(i * 0.035).toFixed(3)}s` } : undefined}>
              <path className={`wedge ${on ? 'on' : ''}`} d={arcPath(s.r0, s.r1 + (on ? 0.012 : 0), s.a0, s.a1)} fill={on ? (bright === null ? FAMILY_COLOR[s.section] : PAPER) : color} />
              {names && !small && (
                <text x={r * Math.cos(mid * RAD)} y={r * Math.sin(mid * RAD)} transform={`rotate(${mid + 90} ${r * Math.cos(mid * RAD)} ${r * Math.sin(mid * RAD)})`} textAnchor="middle" fontSize="3.6" fontWeight="500" fill={on || color === FAMILY_COLOR[s.section] ? '#3a0a1e' : PAPER_DIM} pointerEvents="none" aria-hidden="true">
                  {instrumentLabel(s.id).replace(/^(Double|French) (.)/, (_, _w, c: string) => c.toUpperCase())}
                </text>
              )}
            </g>
          </g>
        )
      })}
      <path d={arcPath(0, 0.06, -180, 0)} fill={PAPER} />
    </svg>
  )
}
