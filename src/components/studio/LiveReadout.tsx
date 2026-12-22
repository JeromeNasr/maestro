import type { ConductingSession } from '@/conducting/conductingSession'
import { StatusTag } from '@/components/ui/StatusTag'
import type { ConductingState } from '@/gesture/types'
import { useAudio, useGesture, useStudio, useVision } from './useConductingSession'

const STATE_TEXT: Record<ConductingState, string> = {
  'no-hand': 'No right hand',
  waiting: 'Waiting for a downbeat',
  conducting: 'Conducting',
  stalled: 'No beats, tempo held',
  'tracking-lost': 'Hand lost, tempo held',
}

/** Live values from the real stores; "—" wherever nothing is being measured. */
export function LiveReadout({ session }: { session: ConductingSession }) {
  const g = useGesture(session, (x) => ({ hands: x.rightPresent || x.leftPresent, bpm: x.bpm === null ? null : Math.round(x.bpm), beats: x.stats.beatsAccepted, mark: x.dynamics.mark, source: x.dynamics.source, trend: x.dynamics.trend, state: x.state }))
  const a = useAudio(session, (x) => ({ bpm: x.currentBpm === null ? null : Math.round(x.currentBpm), ref: x.loaded ? Math.round(x.loaded.referenceBpm) : null, on: x.transport !== 'stopped', at: `${x.bar}.${x.beatInBar}` }))
  const meter = useStudio(session, (s) => s.timeSignature)
  const v = useVision(session, (x) => ({ running: x.status === 'running', demo: x.source === 'demo', conf: Math.round(x.confidence * 20) * 5 }))
  const hands = v.running && g.hands
  const rows: [string, string | number, string][] = [
    ['Your tempo', g.bpm ?? '—', 'beats a minute'],
    ['Music tempo', a.bpm === null || !a.on ? '—' : a.bpm, a.ref === null ? '' : `written at ${a.ref}`],
    ['Dynamics', hands || g.source !== 'default' ? g.mark : '—', g.source === 'hold' ? 'held, left hand lost' : g.trend !== 'steady' ? g.trend : 'left hand'],
    ['Position', a.ref !== null && a.on ? a.at : '—', 'bar and beat'],
    ['Beats detected', g.beats || (v.running ? 0 : '—'), `in ${meter}`],
    ['Tracking', hands ? `${v.conf}%` : '—', 'detector confidence'],
  ]
  return (
    <section className="panel p-4" aria-labelledby="perf-h">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="perf-h" className="panel-title">Performance</h2>
        <div className="flex items-center gap-2">
          <span data-testid="conducting-state" className="text-sm font-medium text-gold-soft">{STATE_TEXT[g.state]}</span>
          {v.demo && <StatusTag kind="demo">Synthetic hands</StatusTag>}
        </div>
      </header>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 xl:grid-cols-6">
        {rows.map(([k, val, unit]) => (
          <div key={k}>
            <dt className="text-sm text-ivory-dim">{k}</dt>
            <dd>
              <span className="figure mt-1 block text-3xl" data-testid={`readout-${k.toLowerCase().replace(/\s+/g, '-')}`}>{val}</span>
              <span className="mt-1 block text-xs text-ivory-mute">{unit}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
