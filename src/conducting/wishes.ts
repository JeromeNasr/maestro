import { DEFAULT_GESTURE_CONFIG } from '@/config/gestureConfig'
import { createPersistentStore, createStore, type Store } from '@/lib/store'
import { markForLevel } from '@/gesture/dynamicsMapper'

/**
 * "The composer's wishes": while the music plays, the score asks for something (faster, softer, back in tempo…) and the conductor has to
 * get the ORCHESTRA there in time and keep it there. Judged only from the tempo and loudness the orchestra really plays, so it is the
 * same game with a camera, with taps or with the sliders. Time is the audio clock: pausing the music pauses the game.
 */
export type TempoWish = 'faster' | 'slower' | 'tempo'
export type LevelWish = 'loud' | 'soft'
export interface Wish { term: string; meaning: string; tempo?: [number, number]; level?: [number, number]; limitSec: number }
export interface WishResult { term: string; points: number; sec: number | null }

export const WISHES = 8
export const HOLD_SEC = 1.5
export const MAX_POINTS = 100
/** Exactly where the marking on the screen becomes f, and where it becomes p. */
const [, SOFT_END, , LOUD] = DEFAULT_GESTURE_CONFIG.dynamics.boundaries
const SOFT = SOFT_END - 0.001
const PAUSE_SEC = 1.8
const TERMS: Record<TempoWish | LevelWish, [string, string]> = {
  faster: ['più mosso', 'faster'], slower: ['meno mosso', 'slower'], tempo: ['a tempo', 'back to the written speed'], loud: ['forte', 'loud'], soft: ['piano', 'soft'],
}

export interface WishState {
  phase: 'idle' | 'playing' | 'done'
  /** Which wish this is, 0-based. */
  index: number
  /** null in the short rest between two wishes. */
  wish: Wish | null
  leftSec: number
  /** 0–1: how much of the holding time is done. */
  held: number
  /** What the orchestra does now and has to do, in words. */
  now: string
  goal: string
  results: WishResult[]
  score: number
  /** A synthetic conductor took part: the score is shown but not kept. */
  demo: boolean
  /** This score beat the best one kept on this device. */
  record: boolean
}
export interface Playing { sec: number; bpm: number | null; level: number; demo: boolean }

const IDLE: WishState = { phase: 'idle', index: 0, wish: null, leftSec: 0, held: 0, now: '', goal: '', results: [], score: 0, demo: false, record: false }
export const bestWishes = createPersistentStore<number>('maestro.wishes.v1', 0, (raw) => (typeof raw === 'number' && raw >= 0 && raw <= WISHES * MAX_POINTS ? Math.round(raw) : 0))

/** Choose a wish that is possible, and different from what the orchestra is doing already. The last two ask for two things at once. */
export function nextWish(index: number, bpm: number, level: number, referenceBpm: number, last: string, random: () => number): Wish {
  const tempo: [TempoWish, [number, number]][] = []
  if (bpm * 1.12 <= referenceBpm * 1.4) tempo.push(['faster', [bpm * 1.12, Infinity]])
  if (bpm * 0.88 >= referenceBpm * 0.62) tempo.push(['slower', [0, bpm * 0.88]])
  if (Math.abs(bpm / referenceBpm - 1) > 0.1) tempo.push(['tempo', [referenceBpm * 0.94, referenceBpm * 1.06]])
  const loud: [LevelWish, [number, number]][] = []
  if (level < 0.6) loud.push(['loud', [LOUD, 1]])
  if (level > 0.4) loud.push(['soft', [0, SOFT]])
  const pick = <T,>(list: T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))]
  const t = pick(tempo.filter(([k]) => TERMS[k][0] !== last || tempo.length === 1))
  const l = pick(loud)
  if (index >= WISHES - 2) return { term: `${TERMS[t[0]][0]} e ${TERMS[l[0]][0]}`, meaning: `${TERMS[t[0]][1]} and ${TERMS[l[0]][1]}`, tempo: t[1], level: l[1], limitSec: 18 }
  // alternate roughly, so both hands get work
  const sameLevel = TERMS[l[0]][0] === last
  const sameTempo = TERMS[t[0]][0] === last
  return sameLevel || (!sameTempo && random() < 0.5) ? { term: TERMS[t[0]][0], meaning: TERMS[t[0]][1], tempo: t[1], limitSec: 15 } : { term: TERMS[l[0]][0], meaning: TERMS[l[0]][1], level: l[1], limitSec: 10 }
}

const inside = (v: number, r?: [number, number]) => !r || (v >= r[0] && v <= r[1])
/** Full marks in the first third of the time, falling to 40 for the last moment. */
export const pointsFor = (sec: number, limit: number) => Math.round(MAX_POINTS - 60 * Math.max(0, Math.min(1, (sec - limit / 3) / (limit * (2 / 3)))))

function describe(w: Wish, bpm: number, level: number): { now: string; goal: string } {
  const now: string[] = []
  const goal: string[] = []
  if (w.tempo) {
    now.push(`${Math.round(bpm)} beats a minute`)
    goal.push(w.tempo[1] === Infinity ? `${Math.ceil(w.tempo[0])} or more` : w.tempo[0] === 0 ? `${Math.floor(w.tempo[1])} or less` : `${Math.ceil(w.tempo[0])} to ${Math.floor(w.tempo[1])}`)
  }
  if (w.level) {
    now.push(markForLevel(level))
    goal.push(w.level[1] === 1 ? 'f or louder' : 'p or softer')
  }
  return { now: now.join(', '), goal: goal.join(', ') }
}

export class WishGame {
  readonly store: Store<WishState> = createStore<WishState>(IDLE)
  private reference = 100
  private issuedAt = 0
  private heldFrom: number | null = null
  private restUntil = 0
  private last = ''
  constructor(private random: () => number = Math.random, private best: Store<number> = bestWishes) {}

  get playing() {
    return this.store.get().phase === 'playing'
  }
  begin(referenceBpm: number, sec: number) {
    this.reference = referenceBpm
    this.heldFrom = null
    this.last = ''
    this.restUntil = sec + 6 // time to find the beat first
    this.store.set({ ...IDLE, phase: 'playing' })
  }
  close() {
    this.store.set(IDLE)
  }
  /** The music stopped. What was achieved so far is shown; nothing achieved, nothing shown. */
  stopped() {
    if (this.playing) this.finish()
  }

  feed({ sec, bpm, level, demo }: Playing) {
    const s = this.store.get()
    if (s.phase !== 'playing' || bpm === null) return
    if (demo && !s.demo) this.store.set((x) => ({ ...x, demo: true }))
    if (!s.wish) {
      if (sec < this.restUntil) return
      const wish = nextWish(s.index, bpm, level, this.reference, this.last, this.random)
      this.last = wish.term
      this.issuedAt = sec
      this.heldFrom = null
      this.store.set((x) => ({ ...x, wish, leftSec: wish.limitSec, held: 0, ...describe(wish, bpm, level) }))
      return
    }
    const w = s.wish
    const used = sec - this.issuedAt
    const ok = inside(bpm, w.tempo) && inside(level, w.level)
    if (!ok) this.heldFrom = null
    else this.heldFrom ??= sec
    const held = this.heldFrom === null ? 0 : (sec - this.heldFrom) / HOLD_SEC
    if (held >= 1) return this.result({ term: w.term, sec: this.heldFrom! - this.issuedAt, points: pointsFor(this.heldFrom! - this.issuedAt, w.limitSec) }, sec)
    // somebody who is there when the time runs out may finish holding
    if (used >= w.limitSec && !ok) return this.result({ term: w.term, sec: null, points: 0 }, sec)
    this.store.set((x) => ({ ...x, leftSec: Math.max(0, w.limitSec - used), held, ...describe(w, bpm, level) }))
  }

  private result(r: WishResult, sec: number) {
    this.restUntil = sec + PAUSE_SEC
    this.store.set((s) => ({ ...s, wish: null, held: 0, index: s.index + 1, results: [...s.results, r], score: s.score + r.points }))
    if (this.store.get().index >= WISHES) this.finish()
  }
  private finish() {
    const s = this.store.get()
    if (!s.results.length) return this.store.set(IDLE)
    const record = !s.demo && s.results.length === WISHES && s.score > this.best.get()
    if (record) this.best.set(s.score)
    this.store.set({ ...s, phase: 'done', wish: null, record })
  }
}
