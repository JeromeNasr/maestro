import { InstrumentPreview, type HeldNote } from '@/audio/instrumentPreview'
import type { InstrumentId } from '@/audio/instruments'
import { createPersistentStore, createStore } from '@/lib/store'
import type { HandFrame, TrackedHand } from '@/vision/types'
import { AIR_VOICES, EchoJudge, Grip, growPhrase, ladder, laneAt, levelAt, openness, PADS, padAt, slidePitch, Striker, TuneGuide, TUNES, type AirVoice, type ScaleId, type TuneId } from './airField'
import { BEAT, CHORD_NOTES, due, LayerRecorder, LOOP_BEATS, LOOP_SEC, MAX_LAYERS, type Layer } from './loop'
import { sound } from './loopFile'
import { AirTrace } from './airTrace'
import { savedLoop } from './savedLoop'

/** 0 = the main hand, 1 = the other one (it plays only when a second instrument is chosen). */
export type Hand = 0 | 1

export interface AirSnapshot {
  mode: 'melody' | 'drums'
  voice: AirVoice
  /** The other hand's instrument; null = that hand sets the loudness. */
  second: AirVoice | null
  scale: ScaleId
  slide: boolean
  chords: boolean
  /** off = nothing fetched yet; sound needs a click first. */
  sound: 'off' | 'loading' | 'ready' | 'error'
  /** The notes sounding now (0 = lowest), one for each hand. */
  lane: number | null
  lane2: number | null
  /** Drum hits so far: which pad last, and how many (so the same pad twice is seen twice). */
  hit: { pad: number; n: number } | null
  tune: { id: TuneId; at: number; next: number | null; done: boolean } | null
  echo: { phase: 'listen' | 'repeat' | 'lost'; length: number; at: number; best: number } | null
  layers: readonly Layer[]
  /** The layers are repeating now (a loop brought back from last time waits to be asked). */
  looping: boolean
  /** Recording a layer: counting in, or on. */
  rec: 'count' | 'on' | null
  /** Beat of the loop, 0–15, while it runs. In a count-in: beats still to wait, 4–1. */
  beat: number | null
  snap: boolean
}

export const bestEcho = createPersistentStore<number>('maestro.echo.v1', 0, (raw) => (typeof raw === 'number' && raw >= 0 && raw < 1000 ? Math.floor(raw) : 0))

const AHEAD = 0.3
const ECHO_NOTE_MS = 520

/** Playing instruments in the air: positions in, notes out. The camera, a mouse and the keyboard all go through the same few calls. */
export class AirSession {
  readonly store = createStore<AirSnapshot>({
    mode: 'melody', voice: AIR_VOICES[0], second: null, scale: 'five', slide: false, chords: false, sound: 'off', lane: null, lane2: null, hit: null, tune: null, echo: null,
    layers: savedLoop.get(), looping: false, rec: null, beat: null, snap: true,
  })
  private player: InstrumentPreview | null = null
  private held: [{ note: HeldNote; midi: number } | null, { note: HeldNote; midi: number } | null] = [null, null]
  private level = 0.36
  private grips = [new Grip(), new Grip()] as const
  private strikers = { left: new Striker(), right: new Striker() }
  private guide: TuneGuide | null = null
  private phrase: number[] = []
  private judge: EchoJudge | null = null
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private clock: ReturnType<typeof setInterval> | null = null
  private origin = 0
  private planned = 0
  private recorder: LayerRecorder | null = null
  private layerNo = Math.max(0, ...savedLoop.get().map((l) => l.key))
  readonly trace = new AirTrace()
  private loads = 0
  private loading: Promise<boolean> = Promise.resolve(false)
  /** Counts the recordings asked for and called off, so that one still waiting for its instruments knows whether it is wanted. */
  private asked = 0
  /** How long ago the picture being acted on was taken (seconds); 0 for mouse and keys. Recording puts notes back by this much. */
  private late = 0

  constructor(private makePlayer: () => InstrumentPreview = () => new InstrumentPreview(), private random: () => number = Math.random, private wallClock: () => number = () => performance.now()) {}

  private patch(p: Partial<AirSnapshot>) {
    this.store.set((s) => ({ ...s, ...p }))
  }

  /** Fetch what the current choice needs. The first call must come from a click or key. Answers no when it failed, or when a newer choice has overtaken it. */
  enable(): Promise<boolean> {
    return (this.loading = this.fetch())
  }
  /** The same, for what has to go on once the sound is there: whatever is chosen meanwhile, it waits for that. */
  private async ready(): Promise<boolean> {
    let last = this.enable()
    let ok = await last
    while (last !== this.loading) ok = await (last = this.loading)
    return ok
  }
  private async fetch(): Promise<boolean> {
    const my = ++this.loads
    const p = (this.player ??= this.makePlayer())
    const s = this.store.get()
    const need = new Set<InstrumentId>(s.mode === 'drums' ? PADS.map((x) => x.id) : s.second ? [s.voice.id, s.second.id] : [s.voice.id])
    if (s.looping) s.layers.forEach((l) => l.notes.forEach((n) => need.add(n.id)))
    if (s.chords) CHORD_NOTES.forEach((n) => need.add(n.id))
    this.patch({ sound: 'loading' })
    try {
      for (const id of need) await p.load(id)
      await p.resume()
    } catch {
      if (my === this.loads && this.player === p) this.patch({ sound: 'error' })
      return false
    }
    if (my !== this.loads || this.player !== p) return false
    this.patch({ sound: 'ready' })
    this.runClock()
    return true
  }
  /** Something about what is played changed: silence the hands, fetch what is missing. */
  private async refresh() {
    this.hush()
    this.runClock()
    if (this.store.get().sound !== 'off') await this.enable()
  }

  setMode(mode: AirSnapshot['mode']) {
    this.endEcho()
    if (mode === 'drums') this.guide = null
    this.patch({ mode, tune: mode === 'drums' ? null : this.store.get().tune })
    this.strikers.left.reset()
    this.strikers.right.reset()
    void this.refresh()
  }
  setVoice(id: InstrumentId) {
    this.patch({ voice: AIR_VOICES.find((v) => v.id === id) ?? AIR_VOICES[0] })
    void this.refresh()
  }
  setSecond(id: InstrumentId | null) {
    this.patch({ second: AIR_VOICES.find((v) => v.id === id) ?? null })
    void this.refresh()
  }
  setScale(scale: ScaleId) {
    this.endEcho()
    this.guide = null
    this.patch({ scale, tune: null })
    void this.refresh()
  }
  setSlide(slide: boolean) {
    this.hush()
    this.patch({ slide })
  }
  setSnap(snap: boolean) {
    this.patch({ snap })
  }
  setChords(chords: boolean) {
    if (!chords) this.cut()
    this.patch({ chords })
    void this.refresh()
  }
  setTune(id: TuneId) {
    this.endEcho()
    this.dropRecording()
    this.cut()
    this.patch({ looping: false }) // its panel, with the stop button, is not on the page now
    this.guide = new TuneGuide(TUNES.find((x) => x.id === id)!.steps)
    this.patch({ scale: 'eight', chords: false, tune: { id, at: 0, next: this.guide.next, done: false } })
    void this.refresh()
  }

  // ───────────── playing ─────────────

  /** Sound this lane (null = silence). Safe to call on every frame. `y` is only needed for sliding. */
  play(lane: number | null, tMs: number, hand: Hand = 0, y?: number) {
    const s = this.store.get()
    if (s.sound !== 'ready' || s.mode !== 'melody' || s.echo?.phase === 'listen') return
    const before = hand ? s.lane2 : s.lane
    const voice = hand ? s.second : s.voice
    if (!voice) return
    const notes = ladder(voice, s.scale)
    const bent = s.slide && lane !== null && y !== undefined ? slidePitch(y, notes) : null
    if (bent !== null && this.held[hand] && before !== null) {
      if (Math.abs(bent - this.held[hand].midi) > 5) this.attack(hand, bent) // too far for one recording: a fresh one takes over
      else this.held[hand].note.bend(bent)
      if (lane !== before) this.mark(hand, lane)
    } else if (lane !== before) {
      this.attack(hand, lane === null ? null : (bent ?? notes[lane]))
      this.mark(hand, lane)
    }
    if (hand) return
    const g = this.guide?.feed(tMs, lane)
    if (g) {
      if (g === 'again' && lane !== null) {
        this.attack(0, notes[lane])
        this.mark(0, lane)
      }
      const at = this.guide!
      this.patch({ tune: s.tune && { ...s.tune, at: at.at, next: at.next, done: at.done } })
    }
    if (s.echo?.phase === 'repeat') this.answer(tMs, lane)
  }
  private attack(hand: Hand, midi: number | null) {
    this.held[hand]?.note.release()
    const s = this.store.get()
    const voice = hand ? s.second : s.voice
    const note = midi === null || !voice ? null : (this.player?.hold(voice.id, midi, this.level) ?? null)
    this.held[hand] = note && midi !== null ? { note, midi } : null
  }
  /** Show the lane, and write it down if a layer is being recorded. */
  private mark(hand: Hand, lane: number | null) {
    const s = this.store.get()
    const voice = hand ? s.second : s.voice
    this.patch(hand ? { lane2: lane } : { lane })
    if (this.player) this.recorder?.hold(hand, lane === null || !voice ? null : { id: voice.id, midi: ladder(voice, s.scale)[lane], level: this.level }, this.player.now - this.late)
  }
  /** The player lets go: one hand, or both. What the echo game is showing is not theirs to cut. */
  rest(hand?: Hand) {
    if (this.store.get().echo?.phase !== 'listen') this.hush(hand)
  }
  private hush(hand?: Hand) {
    for (const h of hand === undefined ? ([0, 1] as const) : [hand]) {
      this.attack(h, null)
      const s = this.store.get()
      if ((h ? s.lane2 : s.lane) !== null) this.mark(h, null)
    }
  }
  setLevel(level: number) {
    this.level = level
    for (const h of this.held) h?.note.level(level)
  }
  strike(pad: number, strength: number) {
    const s = this.store.get()
    const p = this.player
    if (s.sound !== 'ready' || s.mode !== 'drums' || !p) return
    p.note(PADS[pad].id, PADS[pad].midi, p.now, 1, strength, 0.9)
    this.recorder?.hit(PADS[pad].id, PADS[pad].midi, strength, p.now - this.late)
    this.patch({ hit: { pad, n: (s.hit?.n ?? 0) + 1 } })
  }

  /** One camera frame (null = no picture). */
  frame(f: HandFrame | null, aspect = 4 / 3) {
    if (!f) return this.rest()
    this.late = Math.min(0.25, Math.max(0, (this.wallClock() - f.timestampMs) / 1000))
    const s = this.store.get()
    if (s.mode === 'drums') {
      for (const side of ['left', 'right'] as const) {
        const h = f[side]
        if (h?.status !== 'tracking') continue
        const strength = this.strikers[side].feed(f.timestampMs, h.palm.y)
        if (strength !== null) this.strike(padAt(h.palm.x), strength)
      }
    } else if (s.second) {
      this.hand(0, f.right, f.timestampMs, aspect)
      this.hand(1, f.left, f.timestampMs, aspect)
    } else {
      if (f.right && f.left?.status === 'tracking') this.setLevel(levelAt(f.left.palm.y))
      this.hand(0, f.right ?? f.left, f.timestampMs, aspect)
    }
    this.late = 0
    this.trace.add(f, aspect, this.store.get())
  }
  private hand(hand: Hand, h: TrackedHand | null, tMs: number, aspect: number) {
    const grip = this.grips[hand]
    const s = this.store.get()
    const lane = hand ? s.lane2 : s.lane
    if (!h) {
      if (grip.open) this.rest(hand) // only what this hand was playing: the mouse may be at work
      grip.reset()
      return
    }
    const o = h.status === 'tracking' ? openness(h.landmarks, aspect) : null
    if (o !== null) grip.feed(o)
    this.play(grip.open ? laneAt(h.palm.y, lane) : null, tMs, hand, h.palm.y)
  }

  // ───────────── echo ─────────────

  startEcho() {
    this.cut()
    this.guide = null
    this.dropRecording()
    this.patch({ looping: false })
    this.phrase = []
    this.patch({ mode: 'melody', scale: 'five', tune: null, chords: false, echo: { phase: 'listen', length: 0, at: 0, best: bestEcho.get() } })
    this.hush()
    this.runClock()
    void this.ready().then((ok) => {
      if (ok && this.store.get().echo?.phase === 'listen' && !this.phrase.length) this.nextPhrase()
    })
  }
  private later(ms: number, f: () => void) {
    const t = setTimeout(() => {
      this.timers.delete(t)
      f()
    }, ms)
    this.timers.add(t)
  }
  private clearTimers() {
    this.timers.forEach(clearTimeout)
    this.timers.clear()
  }
  private nextPhrase() {
    this.clearTimers()
    this.hush()
    this.phrase = growPhrase(this.phrase, this.random)
    this.patch({ echo: { phase: 'listen', length: this.phrase.length, at: 0, best: bestEcho.get() } })
    this.phrase.forEach((lane, i) => {
      this.later(700 + i * ECHO_NOTE_MS, () => {
        const s = this.store.get()
        this.attack(0, ladder(s.voice, s.scale)[lane])
        this.patch({ lane })
      })
    })
    this.later(700 + this.phrase.length * ECHO_NOTE_MS, () => {
      this.hush()
      this.judge = new EchoJudge(this.phrase)
      const e = this.store.get().echo
      if (e) this.patch({ echo: { ...e, phase: 'repeat' } })
    })
  }
  private answer(tMs: number, lane: number | null) {
    const e = this.store.get().echo
    const r = this.judge?.feed(tMs, lane)
    if (!r || !e) return
    if (r === 'wrong') {
      this.judge = null
      this.patch({ echo: { ...e, phase: 'lost' } })
    } else if (r === 'step') this.patch({ echo: { ...e, at: this.judge!.at } })
    else {
      this.judge = null
      const best = Math.max(e.best, e.length)
      bestEcho.set(best)
      this.patch({ echo: { ...e, at: e.length, best } })
      this.later(450, () => this.nextPhrase())
    }
  }
  private endEcho() {
    this.clearTimers()
    this.judge = null
    if (this.store.get().echo) this.patch({ echo: null })
  }

  // ───────────── loop ─────────────

  /** Count four beats, then write down one pass of the loop as a new layer. If the loop is running, wait for its next beginning. */
  async record(): Promise<void> {
    if (this.store.get().rec || this.store.get().layers.length >= MAX_LAYERS) return
    if (this.store.get().echo) this.endEcho()
    const mine = ++this.asked
    if (this.store.get().sound !== 'ready' && !(await this.ready())) return
    if (mine === this.asked && this.store.get().layers.length && !this.store.get().looping && !(await this.loop(true))) return
    const p = this.player
    if (!p || mine !== this.asked) return
    if (!this.clock) this.beginClock(p.now + 4 * BEAT + 0.1)
    let start = this.origin
    while (start < p.now + 2 * BEAT) start += LOOP_SEC
    this.recorder = new LayerRecorder(start, this.store.get().snap)
    this.patch({ rec: 'count' })
    const { lane, lane2 } = this.store.get()
    if (lane !== null) this.mark(0, lane)
    if (lane2 !== null) this.mark(1, lane2)
    this.pass()
  }
  dropRecording() {
    this.asked++
    this.recorder = null
    if (this.store.get().rec) this.patch({ rec: null })
    this.runClock()
  }
  private setLayers(layers: readonly Layer[], looping = this.store.get().looping) {
    this.patch({ layers, looping: looping && layers.length > 0 })
    savedLoop.set(layers)
  }
  /** Let the layers sound, or rest. */
  async loop(on: boolean): Promise<boolean> {
    if (!on) {
      this.dropRecording()
      this.cut()
    }
    this.patch({ looping: on && this.store.get().layers.length > 0 })
    if (on && !(await this.ready())) {
      this.patch({ looping: false })
      this.runClock()
      return false
    }
    this.runClock()
    return true
  }
  removeLayer(key: number) {
    this.cut()
    this.setLayers(this.store.get().layers.filter((l) => l.key !== key))
    this.runClock()
  }
  /** Put back what "Start over" took away. */
  bringBack(layers: readonly Layer[]) {
    if (!this.store.get().layers.length) this.setLayers(layers, false)
  }
  clearLoop() {
    this.dropRecording()
    this.cut()
    this.setLayers([])
    this.runClock()
  }
  /** Everything that repeats, for saving as a file. */
  loopNotes() {
    const s = this.store.get()
    return [...s.layers.flatMap((l) => l.notes), ...(s.chords ? CHORD_NOTES : [])]
  }

  /** What is sounding of it now: nothing of the loop during the echo game. */
  private repeating() {
    const s = this.store.get()
    return [...(s.looping && !s.echo ? s.layers.flatMap((l) => l.notes) : []), ...(s.chords ? CHORD_NOTES : [])]
  }

  /** Stop what has already been handed to the audio clock, and plan it again from now. */
  private cut() {
    this.hush()
    this.player?.stop()
    if (this.player) this.planned = this.player.now
  }
  private beginClock(origin: number) {
    this.origin = origin
    this.planned = this.player?.now ?? 0 // (earlier than the origin: the count-in comes before it)
    this.clock = setInterval(() => this.pass(), 50)
  }
  private runClock() {
    const s = this.store.get()
    const want = s.chords || (s.looping && !s.echo) || this.recorder !== null
    if (!want) {
      if (this.clock) clearInterval(this.clock)
      this.clock = null
      if (s.beat !== null) this.patch({ beat: null })
    } else if (!this.clock && this.player && s.sound === 'ready') {
      this.beginClock(this.player.now + 0.1)
      this.pass()
    }
  }
  /** One look at the clock: plan the next moments, and move a recording along. Public so tests can drive it. */
  pass() {
    const p = this.player
    if (!p || !this.clock) return
    const now = p.now
    if (this.planned < now) this.planned = now // a sleeping tab must not come back to a pile of notes
    const to = now + AHEAD
    if (to > this.planned) {
      for (const { note, when } of due(this.repeating(), this.origin, this.planned, to)) sound(p, note, when)
      if (this.recorder) {
        const from = this.recorder.start - 4 * BEAT
        for (let b = Math.max(0, Math.ceil((this.planned - from) / BEAT - 1e-6)); from + b * BEAT < Math.min(to, this.recorder.start + LOOP_SEC) - 1e-9; b++) p.tick(from + b * BEAT, b % 4 === 0)
      }
      this.planned = to
    }
    const r = this.recorder
    let rec = this.store.get().rec
    if (r && now >= r.start + LOOP_SEC) {
      const notes = r.finish()
      this.recorder = null
      rec = null
      if (notes.length) {
        const s = this.store.get()
        const name = s.mode === 'drums' ? 'Drums' : s.second ? `${s.voice.label} and ${s.second.label.toLowerCase()}` : s.voice.label
        // its first notes are due already: the pass above could not know them
        for (const { note, when } of due(notes, this.origin, r.start + LOOP_SEC, this.planned)) sound(p, note, Math.max(now, when))
        this.setLayers([...s.layers, { key: ++this.layerNo, name, notes }], true)
      }
    } else if (r && now >= r.start - LayerRecorder.EARLY) rec = 'on'
    const wait = r && now < r.start ? Math.ceil((r.start - now) / BEAT) : 0
    const beat = wait > 0 && wait <= 4 ? wait : now < this.origin ? null : Math.floor(((now - this.origin) % LOOP_SEC) / BEAT) % LOOP_BEATS
    const s = this.store.get()
    if (rec !== s.rec || beat !== s.beat) this.patch({ rec, beat })
    if (!this.recorder && r) this.runClock()
  }

  /** The page is out of sight: silence, and forget a recording that nobody can be playing. */
  sleep() {
    this.endEcho()
    this.dropRecording()
    this.cut()
    if (this.clock) clearInterval(this.clock)
    this.clock = null
    this.patch({ beat: null })
  }
  wake() {
    this.runClock()
  }

  /** Release everything; can be used again afterwards. */
  close() {
    this.loads++
    this.asked++
    this.endEcho()
    this.recorder = null
    this.held = [null, null]
    if (this.clock) clearInterval(this.clock)
    this.clock = null
    this.player?.close()
    this.player = null
    this.patch({ sound: 'off', lane: null, lane2: null, hit: null, rec: null, beat: null, looping: false })
  }
}
