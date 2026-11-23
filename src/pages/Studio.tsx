import { useEffect } from 'react'
import { downgradeIfAuto, watchFramePacing } from '@/lib/perf'
import { BatonPanel } from '@/components/studio/BatonPanel'
import { CameraPanel } from '@/components/studio/CameraPanel'
import { ConductingPanel } from '@/components/studio/ConductingPanel'
import { DemoConductorPanel } from '@/components/studio/DemoConductorPanel'
import { EmergencyBar } from '@/components/studio/EmergencyBar'
import { FeedbackPanel } from '@/components/studio/FeedbackPanel'
import { KeyboardPanel } from '@/components/studio/KeyboardPanel'
import { PracticePanel } from '@/components/studio/PracticePanel'
import { LiveReadout } from '@/components/studio/LiveReadout'
import { MixerPanel } from '@/components/studio/MixerPanel'
import { ScoreView } from '@/components/studio/ScoreView'
import { SessionSummary } from '@/components/studio/SessionSummary'
import { StudioHeader } from '@/components/studio/StudioHeader'
import { TransportPanel } from '@/components/studio/TransportPanel'
import { TuningPanel } from '@/components/studio/TuningPanel'
import { useConductingSession, useStudio } from '@/components/studio/useConductingSession'

/** The conducting studio: camera → hand tracking → gestures → conductor bridge → orchestra, with live feedback. */
export function Studio() {
  const session = useConductingSession()
  const s = useStudio(session)
  // If the page cannot keep up, switch to Lite once (only in Auto) and say so.
  useEffect(() => watchFramePacing(() => { if (downgradeIfAuto()) session.notify('This device is struggling, so MAESTRO switched to Lite mode (smaller camera image, no decoration). Change it in the footer of any other page.') }), [session])
  return (
    <section className="mx-auto max-w-[1500px] px-4 py-6 pb-28 sm:px-6">
      <StudioHeader session={session} />

      {s.notice && (
        <p role="status" className="mb-5 flex items-start justify-between gap-3 border-l-2 border-bronze bg-ink-900 px-4 py-3 text-sm text-ivory-dim">
          <span>{s.notice}</span>
          <button className="shrink-0 text-xs text-ivory-mute hover:text-gold-soft" onClick={() => session.dismissNotice()}>Dismiss</button>
        </p>
      )}
      {s.summary && <div className="mb-5"><SessionSummary record={s.summary} onDismiss={() => session.dismissSummary()} /></div>}
      {s.summaryNote && !s.summary && <p role="status" className="mb-5 border-l-2 border-bronze bg-ink-900 px-4 py-3 text-sm text-ivory-dim">{s.summaryNote}</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="min-w-0 space-y-5">
          <CameraPanel conducting={session} />
          <LiveReadout session={session} />
          <ScoreView session={session} />
          <FeedbackPanel session={session} />
        </div>
        <div className="min-w-0 space-y-5">
          <TransportPanel session={session} />
          <MixerPanel session={session} />
          <DemoConductorPanel session={session} />
          <PracticePanel session={session} />
          <KeyboardPanel session={session} />
          <BatonPanel session={session} />
          <ConductingPanel session={session} />
          <TuningPanel />
        </div>
      </div>
      <EmergencyBar session={session} />
    </section>
  )
}
