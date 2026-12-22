import type { ConductingSession } from '@/conducting/conductingSession'
import { gestureSettings } from '@/config/settings'
import { useStore } from '@/lib/store'
import { FAMILY_COLOR } from '@/lib/theme'
import { SECTIONS } from '@/orchestra/sections'
import { LevelMeter } from './LevelMeter'
import { useAudio, useGesture, useMix } from './useConductingSession'

/** Orchestra section controls. Every control changes the real audio graph; the meters read the real output. */
export function MixerPanel({ session }: { session: ConductingSession }) {
  const mix = useMix(session, (m) => m)
  const used = useAudio(session, (a) => a.loaded?.sections)
  const held = useGesture(session, (g) => g.mixer.section)
  return (
    <section className="panel p-4" aria-labelledby="mix-h">
      <h2 id="mix-h" className="panel-title">Orchestra</h2>
      <ul className="mt-3 space-y-3">
        {SECTIONS.map((s, i) => {
          const m = mix.sections[s.id]
          return (
            <li key={s.id} data-testid={`section-${s.id}`} data-held={held === s.id ? 'true' : undefined} className={held === s.id ? '-mx-2 rounded-md bg-ink-700 px-2 py-1.5' : ''}>
              <div className="flex items-center gap-2">
                <span className="flex w-[7.2rem] shrink-0 items-center gap-2 text-sm">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold text-ink-950" style={{ background: FAMILY_COLOR[s.id] }} aria-hidden="true">{i + 1}</span>{s.label}
                </span>
                <input
                  type="range" min={0} max={1} step={0.01} value={m.volume} aria-label={`${s.label} volume`}
                  onChange={(e) => session.mixer.setVolume(s.id, Number(e.target.value))} className="min-w-0 flex-1"
                />
                <button className={`btn !px-2.5 !py-1 !text-xs ${m.muted ? 'btn-gold' : 'btn-ghost'}`} aria-pressed={m.muted} aria-label={`Mute ${s.label}`} onClick={() => session.mixer.setMuted(s.id, !m.muted)}>Mute</button>
                <button className={`btn !px-2.5 !py-1 !text-xs ${m.solo ? 'btn-gold' : 'btn-ghost'}`} aria-pressed={m.solo} aria-label={`Solo ${s.label}`} onClick={() => session.mixer.setSolo(s.id, !m.solo)}>Solo</button>
              </div>
              <div className="mt-1.5 flex items-center gap-2 pl-7">
                <LevelMeter session={session} id={s.id} label={s.label} />
                {used && !used.includes(s.id) && <span className="text-xs text-ivory-mute">not in this piece</span>}
              </div>
            </li>
          )
        })}
        <li className="flex items-center gap-2 pt-1">
          <span className="w-[7.2rem] shrink-0 pl-7 text-sm">Master</span>
          <input type="range" min={0} max={1} step={0.01} value={mix.master} aria-label="Master volume" onChange={(e) => session.mixer.setMaster(Number(e.target.value))} className="min-w-0 flex-1" />
        </li>
      </ul>
      <FingerMixer session={session} />
    </section>
  )
}

function FingerMixer({ session }: { session: ConductingSession }) {
  const cfg = useStore(gestureSettings)
  const text = useGesture(session, (g) => {
    const h = g.mixer
    const label = (id: string) => SECTIONS.find((s) => s.id === id)!.label
    if (h.section) return `In your hand: ${label(h.section)}, ${Math.round(h.volume * 100)}%${h.volume < 0.03 ? ' (off)' : ''}`
    if (h.candidate) return `Hold… ${label(h.candidate)} ${Math.round(h.progress * 10) * 10}%`
    if (h.fingers === null || !g.leftPresent) return ''
    return h.fingers === 0 ? 'A fist' : `${h.fingers} finger${h.fingers === 1 ? '' : 's'} shown${h.fingers > 4 ? '' : ', hold still'}`
  })
  return (
    <div className="mt-4 border-t hairline pt-3" data-testid="finger-mixer">
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        Mix with the fingers of your left hand
        <input type="checkbox" checked={cfg.mixer.enabled} aria-label="Finger mixer" onChange={(e) => gestureSettings.set({ ...cfg, mixer: { ...cfg.mixer, enabled: e.target.checked } })} />
      </label>
      {cfg.mixer.enabled ? (
        <>
          <p className="mt-1.5 text-sm text-ivory-dim" data-testid="finger-mixer-help">Tuck your thumb, show the family’s number in fingers and hold still. Then raise or lower your hand to set its volume. A fist lets go.</p>
          <p role="status" className="mt-1 min-h-[1.25rem] text-sm font-medium text-gold-soft" data-testid="finger-mixer-status">{text}</p>
        </>
      ) : (
        <p className="mt-1.5 text-sm text-ivory-dim">Off. The sliders above still work.</p>
      )}
    </div>
  )
}
