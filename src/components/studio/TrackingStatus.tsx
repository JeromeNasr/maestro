import type { SideTracking } from '@/vision/types'
import type { ConductingSession } from '@/conducting/conductingSession'
import type { VisionSnapshot } from '@/vision/visionSession'
import { useVision } from './useConductingSession'
import { StatusTag } from '@/components/ui/StatusTag'

function describe(s: SideTracking): { text: string; tone: string } {
  if (s.status === 'tracking') return { text: `Tracking, ${Math.round(s.confidence * 20) * 5}%`, tone: 'text-gold' }
  if (s.status === 'holding') return { text: `Lost, holding ${(s.lostForMs / 1000).toFixed(0)} s`, tone: 'text-gold-soft' }
  return { text: 'Not detected', tone: 'text-ivory-mute' }
}

export function handednessText(h: VisionSnapshot['handedness']): string {
  switch (h.origin) {
    case 'calibration': return h.swap ? 'Verified by calibration — labels swapped' : 'Verified by calibration — labels as reported'
    case 'user-as-reported': return 'Manual: labels as reported'
    case 'user-swapped': return 'Manual: labels swapped'
    case 'demo': return 'Demonstration hands'
    default: return 'Left and right not verified yet: run Calibrate once'
  }
}

/** Numbers are rounded so the line is only rewritten when it would read differently. */
export function TrackingStatus({ session }: { session: ConductingSession }) {
  const v = useVision(session, (x) => {
    const live = x.status === 'running' || x.status === 'paused'
    const l = describe(x.left)
    const r = describe(x.right)
    return {
      live, paused: x.status === 'paused', camera: x.source === 'camera', left: live ? l.text : 'Off', right: live ? r.text : 'Off', leftTone: live ? l.tone : 'text-ivory-dim', rightTone: live ? r.tone : 'text-ivory-dim',
      labels: handednessText(x.handedness), verified: x.handedness.verified, note: x.delegateNote,
      perf: `${x.fps ? Math.round(x.fps) : '…'} pictures a second, ${x.inferenceMs ? Math.round(x.inferenceMs / 5) * 5 : '…'} ms each on the ${x.delegate}, model: ${x.assetOrigin === 'cdn' ? 'CDN' : 'local'}`,
    }
  })
  return (
    <div className="space-y-1.5 px-4 py-3 text-sm" aria-label="Tracking status" role="group">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-ivory-dim">
        <span>Left hand <span data-testid="left-status" className={`ml-1 font-medium ${v.leftTone}`}>{v.left}</span></span>
        <span>Right hand <span data-testid="right-status" className={`ml-1 font-medium ${v.rightTone}`}>{v.right}</span></span>
        {v.paused && <StatusTag kind="neutral">Paused (tab hidden)</StatusTag>}
      </div>
      <p className={v.verified ? 'text-ivory-dim' : 'text-gold-soft'} data-testid="handedness-status">{v.labels}</p>
      {v.live && v.camera && <p className="text-ivory-dim" data-testid="perf-status">{v.perf}</p>}
      {v.note && <p role="status" className="text-gold-soft">{v.note}</p>}
    </div>
  )
}
