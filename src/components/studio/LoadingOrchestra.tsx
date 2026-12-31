import type { ConductingSession } from '@/conducting/conductingSession'
import { useAudio } from './useConductingSession'

/** Which instruments are on their way, and how far along the whole orchestra is. Nothing while nothing loads. */
export function LoadingOrchestra({ session, className = '' }: { session: ConductingSession; className?: string }) {
  const s = useAudio(session, (x) => x.samples)
  if (s.state !== 'loading') return null
  return (
    <div role="status" className={`text-sm text-ivory-dim ${className}`} data-testid="samples-loading">
      Loading the orchestra{s.current ? `: ${s.current}` : '…'}
      {s.total > 0 && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-600" role="progressbar" aria-label="Loading orchestral samples" aria-valuemin={0} aria-valuemax={s.total} aria-valuenow={s.loaded}>
          <div className="bar h-full w-full bg-gold" style={{ transform: `scaleX(${s.loaded / s.total})` }} />
        </div>
      )}
    </div>
  )
}
