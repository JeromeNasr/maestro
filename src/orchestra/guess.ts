import type { InstrumentId } from '@/audio/instruments'

/** "Guess the instrument": which one plays, what it plays, and four names to choose from. The answers get closer as the streak grows. */
export interface GuessItem { id: InstrumentId; name: string; family: string; range: [number, number] | null }
export interface Question { answer: GuessItem; choices: GuessItem[]; notes: number[] }

const pick = <T,>(xs: readonly T[], rnd: () => number): T => xs[Math.min(xs.length - 1, Math.floor(rnd() * xs.length))]
const shuffle = <T,>(xs: readonly T[], rnd: () => number): T[] => {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function ask(items: readonly GuessItem[], streak: number, last: InstrumentId | null, rnd: () => number): Question {
  const answer = pick(items.filter((i) => i.id !== last), rnd)
  const others = items.filter((i) => i.id !== answer.id)
  const near = shuffle(others.filter((i) => i.family === answer.family), rnd)
  const far = shuffle(others.filter((i) => i.family !== answer.family), rnd)
  const close = Math.min(3, near.length, streak < 3 ? 1 : streak < 6 ? 2 : 3)
  const choices = shuffle([answer, ...near.slice(0, close), ...far.slice(0, 3 - close)], rnd)
  if (!answer.range) return { answer, choices, notes: [60, 60] }
  // a broken chord in the comfortable middle of the instrument: do mi sol do
  const [lo, hi] = answer.range
  const root = Math.max(lo, Math.min(hi - 12, Math.round((lo + hi) / 2) - 6 + Math.floor(rnd() * 5) - 2))
  return { answer, choices, notes: [root, root + 4, root + 7, root + 12] }
}
