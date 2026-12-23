import { InstrumentPreview, type HeldNote } from '@/audio/instrumentPreview'
import type { InstrumentId } from '@/audio/instruments'
import { DEFAULT_GESTURE_CONFIG } from '@/config/gestureConfig'
import { readFingerPose } from '@/gesture/fingerPose'
import { createStore } from '@/lib/store'
import type { HandFrame, TrackedHand } from '@/vision/types'
import { AIR_VOICES, ladder, laneAt, levelAt, openHand, PADS, padAt, Striker, TuneGuide, TUNES, type AirVoice, type ScaleId, type TuneId } from './airField'

export interface AirSnapshot {
  mode: 'melody' | 'drums'
  voice: AirVoice
  scale: ScaleId
  chords: boolean
  /** off = nothing fetched yet; sound needs a click first. */
  sound: 'off' | 'loading' | 'ready' | 'error'
  /** The note sounding now (0 = lowest), or null. */
  lane: number | null
  /** Drum hits so far: which pad last, and how many (so the same pad twice is seen twice). */
  hit: { pad: number; n: number } | null
  tune: { id: TuneId; at: number; next: number | null; done: boolean } | null
}

/** Do, La minor, Fa, Sol: four chords under which every note of the five-note ladder fits. Cellos below, violas above. */
const CHORDS: readonly (readonly [InstrumentId, number])[][] = [
  [['cellos', 36], ['cellos', 43], ['violas', 60], ['violas', 64]],
  [['cellos', 45], ['cellos', 40], ['violas', 60], ['violas', 64]],
  [['cellos', 41], ['cellos', 48], ['violas', 57], ['violas', 65]],
  [['cellos', 43], ['cellos', 38], ['violas', 59], ['violas', 62]],
]
const CHORD_SEC = 2.6

/** Playing instruments in the air: positions in, notes out. The camera, a mouse and the keyboard all go through the same few calls. */
export class AirSession {
  readonly store = createStore<AirSnapshot>({ mode: 'melody', voice: AIR_VOICES[0], scale: 'five', chords: false, sound: 'off', lane: null, hit: null, tune: null })
  private player: InstrumentPreview | null = null
  private held: HeldNote | null = null
  private level = 0.36
  private open = false
  private guide: TuneGuide | null = null
  private strikers = { left: new Striker(), right: new Striker() }
  private chordTimer: ReturnType<typeof setInterval> | null = null
  private nextChord = 0
  private chordNo = 0
  private loads = 0

  constructor(private makePlayer: () => InstrumentPreview = () => new InstrumentPreview()) {}

  private patch(p: Partial<AirSnapshot>) {
    this.store.set((s) => ({ ...s, ...p }))
  }

  /** Fetch what the current choice needs. The first call must come from a click or key. */
  async enable(): Promise<boolean> {
    const my = ++this.loads
    const p = (this.player ??= this.makePlayer())
    const s = this.store.get()
    const need: InstrumentId[] = s.mode === 'drums' ? PADS.map((x) => x.id) : s.chords ? [s.voice.id, 'cellos', 'violas'] : [s.voice.id]
    this.patch({ sound: 'loading' })
    try {
      for (const id of new Set(need)) await p.load(id)
      await p.resume()
    } catch {
      if (my === this.loads && this.player === p) this.patch({ sound: 'error' })
      return false
    }
    if (my !== this.loads || this.player !== p) return false
    this.patch({ sound: 'ready' })
    this.runChords()
    return true
  }
  private refresh() {
    this.rest()
    this.runChords()
    if (this.store.get().sound !== 'off') void this.enable()
  }

  setMode(mode: AirSnapshot['mode']) {
    this.patch({ mode, tune: mode === 'drums' ? null : this.store.get().tune })
    if (mode === 'drums') this.guide = null
    this.strikers.left.reset()
    this.strikers.right.reset()
    this.refresh()
  }
  setVoice(id: InstrumentId) {
    this.patch({ voice: AIR_VOICES.find((v) => v.id === id) ?? AIR_VOICES[0] })
    this.refresh()
  }
  setScale(scale: ScaleId) {
    this.guide = null
    this.patch({ scale, tune: null })
    this.refresh()
  }
  setChords(chords: boolean) {
    this.patch({ chords })
    this.refresh()
  }
  setTune(id: TuneId | null) {
    const t = TUNES.find((x) => x.id === id)
    this.guide = t ? new TuneGuide(t.steps) : null
    this.patch(t ? { scale: 'eight', chords: false } : {})
    this.showTune(t?.id)
    this.refresh()
  }
  private showTune(id = this.store.get().tune?.id) {
    this.patch({ tune: this.guide && id ? { id, at: this.guide.at, next: this.guide.next, done: this.guide.done } : null })
  }

  // ───────────── playing ─────────────

  /** Sound this lane (null = silence). Safe to call on every frame. */
  play(lane: number | null, tMs: number) {
    const s = this.store.get()
    if (s.sound !== 'ready' || s.mode !== 'melody') return
    if (lane !== s.lane) this.attack(lane)
    const g = this.guide?.feed(tMs, lane)
    if (!g) return
    if (g === 'again') this.attack(lane)
    this.showTune()
  }
  private attack(lane: number | null) {
    this.held?.release()
    const s = this.store.get()
    this.held = lane === null ? null : (this.player?.hold(s.voice.id, ladder(s.voice, s.scale)[lane], this.level) ?? null)
    if (lane !== s.lane) this.patch({ lane })
  }
  rest() {
    this.attack(null)
  }
  setLevel(level: number) {
    this.level = level
    this.held?.level(level)
  }
  strike(pad: number, strength: number) {
    const s = this.store.get()
    const p = this.player
    if (s.sound !== 'ready' || s.mode !== 'drums' || !p) return
    p.note(PADS[pad].id, PADS[pad].midi, p.now, 1, strength, 0.9)
    this.patch({ hit: { pad, n: (s.hit?.n ?? 0) + 1 } })
  }

  /** One camera frame (null = no picture). */
  frame(f: HandFrame | null, aspect = 4 / 3) {
    if (!f) return this.rest()
    if (this.store.get().mode === 'drums') {
      for (const side of ['left', 'right'] as const) {
        const h = f[side]
        if (h?.status !== 'tracking') continue
        const strength = this.strikers[side].feed(f.timestampMs, h.palm.y)
        if (strength !== null) this.strike(padAt(h.palm.x), strength)
      }
      return
    }
    const main: TrackedHand | null = f.right ?? f.left
    if (!main) {
      this.open = false
      return this.rest()
    }
    if (f.right && f.left?.status === 'tracking') this.setLevel(levelAt(f.left.palm.y))
    const pose = readFingerPose(main.landmarks, aspect, DEFAULT_GESTURE_CONFIG.mixer)
    if (pose && main.status === 'tracking') this.open = openHand(pose.count, this.open)
    this.play(this.open ? laneAt(main.palm.y, this.store.get().lane) : null, f.timestampMs)
  }

  // ───────────── chords ─────────────

  private runChords() {
    const s = this.store.get()
    const want = s.chords && s.mode === 'melody' && s.sound === 'ready'
    if (!want) {
      if (this.chordTimer) {
        clearInterval(this.chordTimer)
        this.chordTimer = null
        this.player?.stop() // the chord that is sounding should not outlive the choice
      }
      return
    }
    if (this.chordTimer || !this.player) return
    this.nextChord = this.player.now + 0.1
    this.chordNo = 0
    const ahead = () => {
      const p = this.player
      if (!p) return
      if (this.nextChord < p.now) this.nextChord = p.now + 0.05 // a sleeping tab must not come back to a pile of chords
      while (this.nextChord < p.now + 0.6) {
        for (const [id, midi] of CHORDS[this.chordNo % CHORDS.length]) p.note(id, midi, this.nextChord, CHORD_SEC - 0.1, 0.5, 0.2)
        this.nextChord += CHORD_SEC
        this.chordNo++
      }
    }
    ahead()
    this.chordTimer = setInterval(ahead, 200)
  }

  /** Release everything; can be used again afterwards. */
  close() {
    this.loads++
    this.held = null
    if (this.chordTimer) clearInterval(this.chordTimer)
    this.chordTimer = null
    this.player?.close()
    this.player = null
    this.patch({ sound: 'off', lane: null, hit: null })
  }
}
