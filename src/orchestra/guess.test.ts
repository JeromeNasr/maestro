import { FAMILIES } from './lore'
import { ask, type GuessItem } from './guess'

it('guess the instrument: four different names including the answer, playable notes, no repeat, harder later', () => {
  const items: GuessItem[] = FAMILIES.flatMap((f) => f.instruments.map((i) => ({ id: i.sound, name: i.name, family: f.id, range: i.range ?? null })))
  let x = 3
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647
  let last = null
  for (let k = 0; k < 400; k++) {
    const q = ask(items, k % 10, last, rnd)
    expect(q.answer.id).not.toBe(last)
    expect(new Set(q.choices.map((c) => c.name)).size).toBe(4)
    expect(q.choices).toContain(q.answer)
    if (q.answer.range) for (const n of q.notes) expect(n >= q.answer.range[0] && n <= q.answer.range[1]).toBe(true)
    if (k % 10 >= 6) expect(q.choices.filter((c) => c.family === q.answer.family).length).toBeGreaterThanOrEqual(3)
    last = q.answer.id
  }
})
