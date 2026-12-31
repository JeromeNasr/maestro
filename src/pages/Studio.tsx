import { useEffect, useState } from 'react'
import { PerfSelector } from '@/app/Layout'
import { BatonPanel } from '@/components/studio/BatonPanel'
import { CameraPanel } from '@/components/studio/CameraPanel'
import { ConductingPanel } from '@/components/studio/ConductingPanel'
import { DemoConductorPanel } from '@/components/studio/DemoConductorPanel'
import { EmergencyBar } from '@/components/studio/EmergencyBar'
import { FirstSteps } from '@/components/studio/FirstSteps'
import { FeedbackPanel } from '@/components/studio/FeedbackPanel'
import { Fold } from '@/components/studio/Fold'
import { KeyboardPanel, useKeyboardConducting } from '@/components/studio/KeyboardPanel'
import { LiveReadout, ShortReadout } from '@/components/studio/LiveReadout'
import { allControls, MoreControls } from '@/components/studio/MoreControls'
import { MixerPanel } from '@/components/studio/MixerPanel'
import { GoalReached, PracticePanel } from '@/components/studio/PracticePanel'
import { SessionSummary } from '@/components/studio/SessionSummary'
import { StagePanel } from '@/components/studio/StagePanel'
import { StudioHeader } from '@/components/studio/StudioHeader'
import { TransportPanel } from '@/components/studio/TransportPanel'
import { TuningPanel } from '@/components/studio/TuningPanel'
import { useConductingSession, useStudio } from '@/components/studio/useConductingSession'
import type { ConductingSession } from '@/conducting/conductingSession'
import { downgradeIfAuto, perfMode, watchFramePacing } from '@/lib/perf'
import { useStore } from '@/lib/store'
import { arrivalTwist } from '@/library/selection'

/**
 * Fills the screen with the stage. If the browser refuses full screen the view still covers the page.
 * Esc stops the music and gives the page back.
 */
function useConcertView(session: ConductingSession): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!on) return
    const html = document.documentElement
    html.dataset.concert = ''
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOn(false) // (EmergencyBar stops the music)
    }
    // In real full screen the browser keeps Esc for itself: all the page sees is that it no longer fills the screen.
    const changed = () => {
      if (document.fullscreenElement) return
      if (session.transport === 'playing') session.stop()
      setOn(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', changed)
    return () => {
      delete html.dataset.concert
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', changed)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [on, session])
  return [on, (next) => {
    if (next) void document.documentElement.requestFullscreen?.().catch(() => {})
    setOn(next)
  }]
}

/** The conducting studio: camera → hand tracking → gestures → conductor bridge → orchestra, with live feedback. */
export function Studio() {
  const session = useConductingSession()
  const s = useStudio(session, (x) => ({ notice: x.notice, summary: x.summary, summaryNote: x.summaryNote }))
  const [concert, setConcert] = useConcertView(session)
  const all = useStore(allControls)
  useKeyboardConducting(session)
  useEffect(() => {
    if (arrivalTwist.get() === 'none') return
    session.setTwist(arrivalTwist.get())
    arrivalTwist.set('none')
  }, [session])
  // If the page cannot keep up, switch to Lite once (only in Auto) and say so.
  const lite = useStore(perfMode) === 'lite'
  useEffect(() => {
    if (lite) return // nothing left to switch off
    return watchFramePacing(() => { if (downgradeIfAuto()) session.notify('This computer is struggling, so MAESTRO switched to Lite: a smaller camera picture and calmer drawing. You can change that at the bottom of this page.') }, { restMs: 2000 })
  }, [session, lite])
  const note = 'mb-4 flex items-start justify-between gap-4 rounded-md bg-ink-700 px-4 py-3 text-sm'
  return (
    <section className="mx-auto max-w-[96rem] px-4 pb-28 pt-2 sm:px-8">
      <StudioHeader session={session} all={all} />
      <FirstSteps session={session} />
      {s.notice && (
        <p role="status" className={`studio-notice ${note}`}>
          <span>{s.notice}</span>
          <button className="textlink shrink-0" onClick={() => session.dismissNotice()}>Dismiss</button>
        </p>
      )}
      {s.summary && <div className="mb-4"><SessionSummary record={s.summary} onDismiss={() => session.dismissSummary()} /></div>}
      {s.summaryNote && !s.summary && <p role="status" className={note}>{s.summaryNote}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(20rem,1fr)]">
        <div className="min-w-0 space-y-4">
          <StagePanel session={session} concert={concert} onConcert={setConcert} />
          <TransportPanel session={session} all={all} />
          {all ? <LiveReadout session={session} /> : <ShortReadout session={session} />}
          <MoreControls />
          {all && <FeedbackPanel session={session} />}
          {all && <div className="grid items-start gap-4 xl:grid-cols-2">
            <ConductingPanel session={session} />
            <div className="space-y-4">
              <Fold title="No camera? Tap the beat"><KeyboardPanel session={session} /></Fold>
              <Fold title="Practice goal"><PracticePanel session={session} /></Fold>
            </div>
          </div>}
        </div>
        <div className="min-w-0 space-y-4">
          <CameraPanel conducting={session} />
          <DemoConductorPanel session={session} />
          {all && <>
            <MixerPanel session={session} />
            <Fold title="Baton" testid="baton-panel"><BatonPanel session={session} /></Fold>
            <TuningPanel />
            <div className="px-4 pt-2"><PerfSelector /></div>
          </>}
        </div>
      </div>
      <EmergencyBar session={session} />
      <GoalReached session={session} />
    </section>
  )
}
