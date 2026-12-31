import { barLength, isCompound, writtenBeat, type Meter } from '@/audio/bars'
import type { TimeSignature } from '@/config/gestureConfig'
import type { Composition } from './types'

/** Beats a minute that a hand can still show one by one, and that it can still keep even. */
const QUICKEST = 150
const SLOWEST = 40

/**
 * How to conduct a written meter at a given tempo (quarter notes a minute): the pattern to beat, and how many quarter notes the music
 * moves with each beat. 6/8 goes in two dotted quarters, 2/2 in two halves; a quick waltz gets one beat a bar, a slow Adagio is divided.
 */
export function howToConduct(meter: Meter, quarterBpm: number): { pattern: TimeSignature; quarters: number } {
  let quarters = writtenBeat(meter)
  let beats = barLength(meter) / quarters
  while (quarterBpm / quarters > QUICKEST) {
    const by = beats % 3 === 0 ? 3 : 2
    quarters *= by
    beats = Math.max(1, beats / by)
  }
  while (quarterBpm / quarters < SLOWEST) {
    const by = quarters === writtenBeat(meter) && isCompound(meter) ? 3 : 2
    quarters /= by
    beats *= by
  }
  return { pattern: beats % 3 === 0 ? '3/4' : beats <= 2 ? '2/4' : '4/4', quarters }
}

const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
/** "two beats", for a piece whose pattern is not simply its written meter; null when the beats do not fill the bar evenly. */
export function beatsInWords(c: Pick<Composition, 'meter' | 'beatQuarters'>): string | null {
  const [numerator, denominator] = (c.meter ?? '').split('/').map(Number)
  const word = WORDS[barLength({ numerator, denominator }) / (c.beatQuarters ?? 1)]
  return word ? `${word} beat${word === 'one' ? '' : 's'}` : null
}

/** What to call a way of conducting a piece: "4/4", "2/4 (in two)", "6/8, two beats a bar". */
export function conductingLabel(c: Composition, pattern: TimeSignature): string {
  if (pattern !== c.timeSignature) return `${pattern} (in two)`
  if (!c.meter) return pattern
  const beats = beatsInWords(c)
  return beats ? `${c.meter}, ${beats} a bar` : c.meter
}
