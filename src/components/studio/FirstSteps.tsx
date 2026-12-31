import { useEffect, useState } from 'react'
import type { ConductingSession } from '@/conducting/conductingSession'
import { createPersistentStore, useStore } from '@/lib/store'
import { useAudio, useGesture, useVision } from './useConductingSession'

export const guideDone = createPersistentStore<boolean>('maestro.guide.v1', false, (raw) => raw === true)

/**
 * The way to a first performance, one step at a time. A step is ticked when it has really happened (the camera runs, two hands are seen,
 * the orchestra follows), never because a button was pressed. Gone for good once finished or closed.
 */
export function FirstSteps({ session }: { session: ConductingSession }) {
  const done = useStore(guideDone)
  return done ? null : <Steps session={session} />
}

function Steps({ session }: { session: ConductingSession }) {
  const v = useVision(session, (s) => ({ demo: s.source === 'demo', on: s.status === 'running' && s.source === 'camera', busy: s.status === 'requesting-permission' || s.status === 'loading-model', both: s.left.status === 'tracking' && s.right.status === 'tracking', calibrated: s.handedness.origin === 'calibration', calibrating: s.calibration.step !== 'idle' }))
  const a = useAudio(session, (s) => ({ playing: s.transport === 'playing', loading: s.samples.state === 'loading' || s.status === 'initializing' }))
  const following = useGesture(session, (g) => g.bpm !== null)
  const [seen, setSeen] = useState(false)
  const [skipped, setSkipped] = useState(false)
  useEffect(() => session.vision.store.subscribe(() => {
    const s = session.vision.store.get()
    if (s.source === 'camera' && s.left.status === 'tracking' && s.right.status === 'tracking') setSeen(true)
  }), [session])
  if (v.demo) return null
  const steps: { name: string; ok: boolean; text: string; action?: [string, () => void, boolean?] }[] = [
    { name: 'Camera', ok: v.on, text: 'Turn on your camera. The picture stays on this computer.', action: [v.busy ? 'Turning on…' : 'Turn on the camera', () => void session.vision.startCamera(), v.busy] },
    { name: 'Hands', ok: seen, text: 'Stand back a little and hold up both hands until you see them drawn.' },
    { name: 'Left and right', ok: v.calibrated || skipped, text: v.calibrating ? 'Follow the instructions on the camera picture.' : 'Let MAESTRO learn which hand is which. It takes about 15 seconds.', action: v.calibrating ? undefined : ['Teach it my hands', () => session.vision.startCalibration()] },
    { name: 'Music', ok: a.playing, text: 'Start the orchestra. It plays at the written speed until you take over.', action: [a.loading ? 'The orchestra is coming…' : 'Begin the music', () => void session.start(), a.loading] },
    { name: 'You', ok: a.playing && following, text: 'Beat time with your right hand, each stroke clear and even. After four or five beats the orchestra follows you.' },
  ]
  const at = steps.findIndex((s) => !s.ok)
  const now = steps[at]
  return (
    <section aria-labelledby="guide-h" data-testid="first-steps" className="mb-4 rounded-md bg-ink-700 p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="min-w-[min(100%,16rem)] max-w-2xl flex-1">
          <h2 id="guide-h" className="text-xl">{now ? 'Your first performance' : 'The orchestra is following you'}</h2>
          <p role="status" className="mt-1.5">{now ? now.text : 'Raise your left hand for louder, lower it for softer. Space pauses and Esc stops.'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {now?.action && <button type="button" className="btn btn-gold" disabled={now.action[2]} onClick={now.action[1]}>{now.action[0]}</button>}
          {at === 2 && !v.calibrating && <button type="button" className="btn btn-ghost" onClick={() => setSkipped(true)}>Later</button>}
          <button type="button" className={now ? 'textlink ml-2 text-sm' : 'btn btn-gold'} onClick={() => guideDone.set(true)}>{now ? 'Hide this guide' : 'Got it'}</button>
        </div>
      </div>
      <ol className="mt-4 grid grid-cols-5 gap-1.5 text-xs sm:text-sm">
        {steps.map((s, i) => (
          <li key={s.name} aria-current={i === at ? 'step' : undefined} className={s.ok ? 'text-ivory' : i === at ? 'font-medium text-gold' : 'text-ivory-dim'}>
            <span aria-hidden="true" className={`mb-1.5 block h-1.5 rounded-full ${s.ok ? 'bg-woodwinds' : i === at ? 'bg-gold' : 'bg-ink-600'}`} />
            {s.name}{s.ok && <span className="sr-only"> done</span>}
          </li>
        ))}
      </ol>
    </section>
  )
}
