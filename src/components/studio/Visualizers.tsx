import { DYNAMIC_MARKS, markForLevel } from '@/gesture/dynamicsMapper'
import type { DynamicsTrend } from '@/gesture/types'

/** Dynamics scale. `level` is 0–1, or null when there is no data (idle). Bars up to the current marking are lit. */
export function DynamicsMeter({ level = null, trend = 'steady' }: { level?: number | null; trend?: DynamicsTrend }) {
  const active = level === null ? -1 : DYNAMIC_MARKS.indexOf(markForLevel(level))
  return (
    <div role="img" aria-label={level === null ? 'Dynamics: no data' : `Dynamics ${DYNAMIC_MARKS[active]}${trend === 'steady' ? '' : `, ${trend}`}`}>
      <div className="flex items-end gap-1.5">
        {DYNAMIC_MARKS.map((m, i) => (
          <div key={m} className="flex flex-1 flex-col items-center gap-1.5">
            <div className="flex h-16 w-full items-end">
              <div className={`w-full rounded-md ${i <= active ? 'bg-gold' : 'bg-ink-600'}`} style={{ height: `${28 + i * 14}%` }} />
            </div>
            <span className={`font-display text-sm ${i === active ? 'text-gold' : 'text-ivory-mute'}`}>{m}</span>
          </div>
        ))}
      </div>
      {level !== null && trend !== 'steady' && <p className="mt-1 text-sm text-gold-soft">{trend}</p>}
    </div>
  )
}

/**
 * Beat indicator: one dot per beat of the bar, the current one lit, and a ring that re-triggers on every detected beat
 * (`seq` changes each beat). `beat` null = idle.
 */
export function BeatPulse({ beats, beat, seq, confident = true }: { beats: number; beat: number | null; seq: number | null; confident?: boolean }) {
  return (
    <div className="relative flex h-24 items-center justify-center gap-3" role="img" aria-label={beat === null ? 'Beat indicator: waiting' : `Beat ${beat} of ${beats}`}>
      {seq !== null && <span key={seq} className="pointer-events-none absolute h-10 w-10 animate-pulseRing rounded-full border-2 border-gold" />}
      {Array.from({ length: beats }, (_, i) => (
        <span key={i} className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${beat === i + 1 ? (confident ? 'bg-gold text-ink-950' : 'bg-gold-deep text-ink-950') : 'bg-ink-700 text-ivory-dim'}`}>{i + 1}</span>
      ))}
    </div>
  )
}
