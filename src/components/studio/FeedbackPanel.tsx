import { useEffect, useState } from 'react'
import type { ConductingSession } from '@/conducting/conductingSession'
import { beatsPerBar } from '@/gesture/directions'
import { TrajectoryCanvas } from './TrajectoryCanvas'
import { BeatPulse, DynamicsMeter } from './Visualizers'
import { useGesture, useStudio } from './useConductingSession'

/** Plain-language reasons a stroke was seen but not counted, with what to change. */
export const REJECT_HINT: Record<string, string> = {
  'too-small': 'That movement was too small to count as a beat. Make the stroke a little bigger, or raise the sensitivity in Tuning.',
  'too-slow': 'That stroke was too slow or too long. Move a little faster and stop clearly at the bottom (the ictus).',
  'too-brief': 'That stroke was too quick to read. Slow it down slightly.',
  'too-soon': 'Two strokes came very close together. Give one clear stroke per beat.',
  'off-pattern': 'That direction does not fit the pattern. Follow the dotted shape in the right-hand picture.',
  'awaiting-downbeat': 'Start with a clear downward stroke: that is beat 1.',
}

/** Visual feedback, all driven by real data: detected beats, the right-hand path and the left-hand dynamics. */
export function FeedbackPanel({ session }: { session: ConductingSession }) {
  const s = useStudio(session, (x) => ({ ts: x.timeSignature, beat: x.lastBeat, reject: x.lastReject }))
  const d = useGesture(session, (g) => ({ level: g.dynamics.source === 'default' && !g.leftPresent ? null : Math.round(g.dynamics.level * 20) / 20, trend: g.dynamics.trend }))
  const cue = useGesture(session, (g) => (g.cue.cue && g.cue.progress > 0 ? `Hold to ${g.cue.cue}… ${Math.round(g.cue.progress * 10) * 10}%` : ''))
  // a hint stays for three seconds
  const [expired, setExpired] = useState<number | null>(null)
  const seq = s.reject?.seq
  useEffect(() => {
    if (seq === undefined) return
    const t = setTimeout(() => setExpired(seq), 3000)
    return () => clearTimeout(t)
  }, [seq])
  const hint = s.reject && s.reject.seq !== expired ? REJECT_HINT[s.reject.reason] : ''
  return (
    <section className="panel p-4" aria-labelledby="vf-h">
      <header className="flex items-center justify-between gap-2">
        <h2 id="vf-h" className="panel-title">What it sees in your hands</h2>
        {cue && <span role="status" className="text-sm font-medium text-gold" data-testid="cue-progress">{cue}</span>}
      </header>
      <div className="mt-3 grid gap-6 sm:grid-cols-3">
        <div>
          <p className="label">Beat</p>
          <BeatPulse beats={beatsPerBar(s.ts)} beat={s.beat?.beatInBar ?? null} seq={s.beat?.seq ?? null} confident={s.beat?.usedForTempo ?? true} />
        </div>
        <div>
          <p className="label mb-2">Right hand, and the pattern to follow</p>
          <TrajectoryCanvas input={session.gesture} timeSignature={s.ts} />
        </div>
        <div>
          <p className="label mb-2">Loudness from the left hand</p>
          <DynamicsMeter level={d.level} trend={d.trend} />
        </div>
      </div>
      <p role="status" className="mt-2 min-h-[1.25rem] text-sm text-gold-soft" data-testid="gesture-hint">{hint}</p>
      <SaveTrace session={session} />
    </section>
  )
}

/** Tracking felt wrong? Save the last ~30 s as a small file (palm positions and decisions, no video) for tuning. */
function SaveTrace({ session }: { session: ConductingSession }) {
  const [msg, setMsg] = useState('')
  const save = () => {
    const file = session.traceFile()
    if (!file) return setMsg('Nothing to save yet: start the camera or the virtual conductor first.')
    const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `maestro-trace-${file.savedAt.slice(0, 19).replace(/[:T]/g, '-')}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMsg(`Saved the last ${file.seconds} s. It contains palm positions only: no video or images.`)
  }
  return (
    <p className="mt-1 text-sm text-ivory-dim">
      Tracking felt wrong? <button type="button" className="textlink" onClick={save}>Save a trace</button> of the last 30 seconds: hand positions and beat decisions, never video. <span role="status" className="text-gold-soft">{msg}</span>
    </p>
  )
}
