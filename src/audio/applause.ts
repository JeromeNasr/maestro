/**
 * Applause, computed: there is no recording. Every person claps at their own pace with their own hands; a clap is a few milliseconds of
 * noise through a resonance. People join within the first second and stop one after another towards the end.
 */
export function renderApplause(rate: number, seconds: number, people: number, random: () => number = Math.random): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const len = Math.floor(rate * seconds)
  const left = new Float32Array(len)
  const right = new Float32Array(len)
  const clapLen = Math.floor(rate * 0.03)
  for (let p = 0; p < people; p++) {
    const gap = 0.2 + random() * 0.12
    const pan = random()
    const loud = 0.35 + random() * 0.65
    const w = (2 * Math.PI * (800 + random() * 1700)) / rate
    const r = 0.86 + random() * 0.08
    const stop = seconds * (0.5 + random() * 0.45)
    for (let t = random() * 0.9; t < stop; t += gap * (0.92 + random() * 0.16)) {
      const from = Math.floor(t * rate)
      let y1 = 0
      let y2 = 0
      for (let i = 0; i < clapLen && from + i < len; i++) {
        const y = (random() * 2 - 1) * Math.exp(-i / (rate * 0.005)) + 2 * r * Math.cos(w) * y1 - r * r * y2
        y2 = y1
        y1 = y
        left[from + i] += y * loud * (1 - pan)
        right[from + i] += y * loud * pan
      }
    }
  }
  let peak = 1e-6
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
  for (let i = 0; i < len; i++) {
    left[i] *= 0.5 / peak
    right[i] *= 0.5 / peak
  }
  return [left, right]
}
