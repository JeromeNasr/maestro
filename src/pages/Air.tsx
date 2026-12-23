import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { AirSession } from '@/air/airSession'
import { AIR_VOICES, ladder, laneAt, laneBand, LANES, PADS, padAt, TUNES, type TuneId } from '@/air/airField'
import { instrumentInfo } from '@/audio/instruments'
import { Celebrate } from '@/components/fx/Celebrate'
import { noteName } from '@/lib/notes'
import { useSelect, useStore } from '@/lib/store'
import { FAMILY_COLOR, FAMILY_REST } from '@/lib/theme'
import { createMediaPipeDetector } from '@/vision/mediapipeDetector'
import type { HandFrame } from '@/vision/types'
import { VisionSession } from '@/vision/visionSession'

const KEYS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k']
const typing = (t: EventTarget | null) => t instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)

/** Play an instrument in the air: height is pitch, a fist is silence, and drums are struck where they hang. */
export function Air() {
  const [air] = useState(() => new AirSession())
  const [vision] = useState(() => new VisionSession({ createDetector: createMediaPipeDetector }))
  const s = useSelect(air.store, (x) => ({ mode: x.mode, voice: x.voice, scale: x.scale, chords: x.chords, sound: x.sound, tune: x.tune }))
  const cam = useSelect(vision.store, (v) => ({ status: v.status, error: v.error }))

  useEffect(() => {
    const hidden = () => { if (document.hidden) air.rest() }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      air.close()
      vision.release()
    }
  }, [air, vision])

  // A S D F G H J K hold notes; in drum mode the first four strike.
  useEffect(() => {
    let down: string | null = null
    let beat: ReturnType<typeof setInterval> | null = null
    const up = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== down) return
      down = null
      if (beat) clearInterval(beat)
      air.rest()
    }
    const press = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      const i = KEYS.indexOf(e.key.toLowerCase())
      if (i < 0) return
      const go = () => {
        if (air.store.get().mode === 'drums') {
          if (i < PADS.length) air.strike(i, 0.75)
          return
        }
        down = KEYS[i]
        if (beat) clearInterval(beat)
        air.rest() // the same key again is a new note
        air.play(i, performance.now())
        beat = setInterval(() => air.play(i, performance.now()), 60) // a held key keeps counting for the tune
      }
      if (air.store.get().sound === 'ready') go()
      else void air.enable()
    }
    window.addEventListener('keydown', press)
    window.addEventListener('keyup', up)
    return () => {
      if (beat) clearInterval(beat)
      window.removeEventListener('keydown', press)
      window.removeEventListener('keyup', up)
    }
  }, [air])

  const camBusy = cam.status === 'requesting-permission' || cam.status === 'loading-model'
  const camOn = cam.status === 'running' || cam.status === 'paused'
  const chip = (on: boolean) => `rounded-full px-4 py-2 text-sm font-semibold ${on ? 'bg-ivory text-ink-950' : 'bg-ink-700 hover:bg-ink-600'}`
  return (
    <section className="mx-auto max-w-[90rem] px-4 pb-16 pt-4 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <h1 className="text-4xl sm:text-6xl">Play the air</h1>
          <p className="mt-3 max-w-xl text-ivory-dim">{s.mode === 'drums' ? 'Four drums hang in front of you. Hit them with either hand.' : 'Open your hand and raise it: higher hand, higher note. Close it to a fist to rest. Your other hand sets the loudness.'}</p>
        </div>
        <div role="radiogroup" aria-label="What to play" className="flex gap-2">
          <button type="button" role="radio" aria-checked={s.mode === 'melody'} className={chip(s.mode === 'melody')} onClick={() => air.setMode('melody')}>Melody</button>
          <button type="button" role="radio" aria-checked={s.mode === 'drums'} className={chip(s.mode === 'drums')} onClick={() => air.setMode('drums')}>Drums</button>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
        <Field air={air} vision={vision} camOn={camOn} />
        <div className="space-y-6 lg:min-w-[17rem] lg:max-w-md lg:flex-1">
          <div>
            {camOn ? (
              <button type="button" className="btn btn-ghost w-full" onClick={() => { vision.stop(); air.rest() }}>Stop camera</button>
            ) : (
              <button type="button" className="btn btn-gold w-full" disabled={camBusy} onClick={() => { void air.enable(); void vision.startCamera() }}>{cam.status === 'requesting-permission' ? 'Waiting for permission…' : camBusy ? 'Loading hand tracking…' : 'Play with my hands'}</button>
            )}
            {cam.error && <p role="alert" className="mt-2 text-sm text-gold-soft">{cam.error.title}. {cam.error.message}</p>}
            <p className="mt-2 text-sm text-ivory-dim">The picture stays on this computer. No camera? {s.mode === 'drums' ? 'Click the drums, or press A S D F.' : 'Press and drag on the notes, or hold A S D F G H J K.'}</p>
          </div>
          {s.mode === 'melody' && (
            <>
              <fieldset>
                <legend className="font-display text-lg font-bold">Instrument</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {AIR_VOICES.map((v) => <button key={v.id} type="button" aria-pressed={s.voice.id === v.id} className={chip(s.voice.id === v.id)} onClick={() => air.setVoice(v.id)}>{v.label}</button>)}
                </div>
              </fieldset>
              <label className="block">
                <span className="font-display text-lg font-bold">Notes</span>
                <select value={s.tune ? s.tune.id : s.scale} onChange={(e) => (e.target.value === 'five' || e.target.value === 'eight' ? air.setScale(e.target.value) : air.setTune(e.target.value as TuneId))} className="field mt-2 w-full px-3 py-2.5">
                  <optgroup label="Make it up">
                    <option value="five">Five notes that always sound right</option>
                    <option value="eight">Do re mi fa sol la si do</option>
                  </optgroup>
                  <optgroup label="Follow a tune">
                    {TUNES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </optgroup>
                </select>
              </label>
              {s.tune ? <TuneProgress air={air} id={s.tune.id} at={s.tune.at} done={s.tune.done} /> : (
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.chords} onChange={(e) => air.setChords(e.target.checked)} />Violas and cellos accompany me</label>
              )}
            </>
          )}
          <p role="status" className="text-sm text-gold">{s.sound === 'loading' ? 'Fetching the instrument…' : s.sound === 'error' ? 'The recordings could not be loaded. Check your connection and try again.' : ''}</p>
        </div>
      </div>
      {s.tune?.done && <Bravo />}
    </section>
  )
}

function Bravo() {
  const [show, setShow] = useState(true)
  const end = useCallback(() => setShow(false), [])
  return <Celebrate show={show} onDone={end} />
}

function TuneProgress({ air, id, at, done }: { air: AirSession; id: TuneId; at: number; done: boolean }) {
  const t = TUNES.find((x) => x.id === id)!
  return (
    <div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-600" role="progressbar" aria-label={`Progress through ${t.label}`} aria-valuemin={0} aria-valuemax={t.steps.length} aria-valuenow={at}>
        <div className="bar h-full w-full bg-gold" style={{ transform: `scaleX(${at / t.steps.length})` }} />
      </div>
      <p className="mt-2 text-sm text-ivory-dim">{done ? `That was ${t.label}.` : 'Hold the lit note until the next one lights up. Take your time.'} {t.by}.</p>
      {done && <button type="button" className="btn btn-ghost mt-3" onClick={() => air.setTune(id)}>Play it again</button>}
    </div>
  )
}

/** The playing field: notes as bands of height, or four drums side by side, with the camera's picture faintly behind. */
function Field({ air, vision, camOn }: { air: AirSession; vision: VisionSession; camOn: boolean }) {
  const s = useStore(air.store)
  const video = useRef<HTMLVideoElement>(null)
  const dots = { left: useRef<HTMLDivElement>(null), right: useRef<HTMLDivElement>(null) }
  const { left, right } = dots
  useEffect(() => {
    vision.attachVideo(video.current)
    const place = (el: HTMLDivElement | null, h: HandFrame['left']) => {
      if (!el) return
      el.style.opacity = h ? (h.status === 'tracking' ? '1' : '.4') : '0'
      if (h) el.style.transform = `translate(${(h.palm.x * 100).toFixed(2)}cqw, ${(h.palm.y * 100).toFixed(2)}cqh)`
    }
    const off = vision.onFrame((f) => {
      const size = vision.store.get().videoSize
      air.frame(f, size ? size.width / size.height : undefined)
      place(left.current, f?.left ?? null)
      place(right.current, f?.right ?? null)
    })
    return () => {
      off()
      vision.attachVideo(null)
    }
  }, [air, vision, left, right])

  // Mouse or finger: press = open hand, let go = fist.
  const pressed = useRef<{ y: number } | null>(null)
  const clock = useRef<ReturnType<typeof setInterval> | null>(null)
  const at = (e: PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }
  const sound = () => { if (pressed.current) air.play(laneAt(pressed.current.y, air.store.get().lane), performance.now()) }
  const letGo = () => {
    pressed.current = null
    if (clock.current) clearInterval(clock.current)
    clock.current = null
    air.rest()
  }
  useEffect(() => () => { if (clock.current) clearInterval(clock.current) }, [])
  const press = (e: PointerEvent) => {
    const p = at(e)
    if (air.store.get().mode === 'drums') {
      if (air.store.get().sound === 'ready') air.strike(padAt(p.x), 0.75)
      else void air.enable().then((ok) => ok && air.strike(padAt(p.x), 0.75))
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    pressed.current = p
    if (air.store.get().sound !== 'ready') void air.enable()
    sound()
    clock.current ??= setInterval(sound, 60)
  }
  // Buttons answer Enter and Space (a click without a pointer) with a short note.
  const tap = (lane: number) => {
    void (air.store.get().sound === 'ready' ? Promise.resolve(true) : air.enable()).then((ok) => {
      if (!ok) return
      air.play(lane, performance.now())
      setTimeout(() => {
        air.play(lane, performance.now())
        air.rest()
      }, 420)
    })
  }

  const notes = ladder(s.voice, s.scale)
  const family = s.mode === 'drums' ? 'percussion' : instrumentInfo(s.voice.id).section
  return (
    <div
      data-testid="air-field" data-sound={s.sound} data-lane={s.lane ?? ''} data-hits={s.hit?.n ?? 0}
      className="relative aspect-[4/5] w-full shrink-0 touch-none sm:aspect-[4/3] lg:w-[clamp(28rem,calc((100vh-15.5rem)*4/3),calc(100%-20rem))] select-none overflow-hidden rounded-md bg-ink-900 [container-type:size]"
      onPointerDown={press} onPointerMove={(e) => { if (pressed.current) { pressed.current = at(e); sound() } }} onPointerUp={letGo} onPointerCancel={letGo}
    >
      <video ref={video} muted playsInline aria-label="Camera preview" className={`absolute inset-0 h-full w-full -scale-x-100 object-cover opacity-40 ${camOn ? '' : 'invisible'}`} />
      {s.mode === 'melody' ? Array.from({ length: LANES }, (_, i) => {
        const b = laneBand(i)
        const on = s.lane === i
        const next = s.tune?.next === i
        const lit = on || next
        return (
          <button
            key={i} type="button" onClick={(e) => { if (e.detail === 0) tap(i) }}
            className="wedge absolute inset-x-3 flex items-center justify-between rounded-md px-5 font-display font-black"
            style={{ top: `calc(${b.top * 100}% + 3px)`, height: `calc(${b.height * 100}% - 6px)`, background: on ? FAMILY_COLOR[family] : next ? '#fff1ec' : `${FAMILY_REST[family]}b3`, color: lit ? '#3a0a1e' : '#fff1ec', fontStretch: `${70 + i * 9}%` }}
          >
            <span className="pt-[.14em] text-2xl leading-none sm:text-3xl">{noteName(notes[i], { octave: false })}<span className="sr-only"> {Math.floor(notes[i] / 12) - 1}</span></span>
            {next && <span className="font-sans text-sm font-semibold">{on ? 'Hold it' : 'Next'}</span>}
          </button>
        )
      }) : PADS.map((p, i) => (
        <button
          key={p.id} type="button" onClick={(e) => { if (e.detail === 0) void (s.sound === 'ready' ? Promise.resolve(true) : air.enable()).then((ok) => ok && air.strike(i, 0.75)) }}
          className="absolute inset-y-0 flex flex-col items-center justify-center gap-3" style={{ left: `${i * 25}%`, width: '25%' }}
        >
          <span key={s.hit?.pad === i ? s.hit.n : 0} className={`block aspect-square w-[78%] rounded-full border-[6px] ${s.hit?.pad === i ? 'pop' : ''}`} style={{ borderColor: FAMILY_COLOR.percussion, background: s.hit?.pad === i ? FAMILY_COLOR.percussion : `${FAMILY_REST.percussion}b3` }} />
          <span className="flex min-h-[2.6em] items-start text-center font-display text-sm font-bold sm:text-xl">{p.label}</span>
        </button>
      ))}
      {(['left', 'right'] as const).map((side) => (
        <div key={side} ref={dots[side]} aria-hidden="true" className="pointer-events-none absolute left-0 top-0" style={{ opacity: 0 }}>
          <div className={`-ml-6 -mt-6 h-12 w-12 rounded-full border-4 border-ivory ${side === 'right' ? 'bg-gold' : ''}`} />
        </div>
      ))}
    </div>
  )
}

