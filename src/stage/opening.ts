import type { InstrumentId } from '@/audio/instruments'

/**
 * The first five bars of Beethoven's Fifth (1808, public domain): strings and clarinets in octaves. Used by the front page, silently as
 * the orchestra takes its seats and aloud when asked.
 */
const DESKS: { id: InstrumentId; sample: InstrumentId; drop: number }[] = [
  { id: 'violins', sample: 'violins', drop: 0 },
  { id: 'violins2', sample: 'violins', drop: 0 },
  { id: 'clarinets', sample: 'clarinets', drop: 0 },
  { id: 'violas', sample: 'violas', drop: 12 },
  { id: 'cellos', sample: 'cellos', drop: 12 },
  { id: 'basses', sample: 'basses', drop: 24 },
]
const EIGHTH = 0.15
/** [midi, start in eighths, seconds] — sol sol sol mi♭, fa fa fa re, each long note held (a fermata). */
const MOTIF: [number, number, number][] = [
  [67, 0, 0.12], [67, 1, 0.12], [67, 2, 0.12], [63, 3, 1.15],
  [65, 12, 0.12], [65, 13, 0.12], [65, 14, 0.12], [62, 15, 1.7],
]
export const OPENING_PLAYERS: ReadonlySet<InstrumentId> = new Set(DESKS.map((d) => d.id))
export const OPENING_BEATS = MOTIF.map(([, at, seconds]) => ({ at: at * EIGHTH, seconds }))
export const OPENING_SECONDS = Math.max(...OPENING_BEATS.map((b) => b.at + b.seconds))
/** Notes for the player. Violins II double violins I at the unison from the same recordings, so they are sounded once. */
export const openingNotes = () => MOTIF.flatMap(([midi, at, seconds]) => DESKS.filter((d) => d.id !== 'violins2').map((d) => ({ id: d.sample, midi: midi - d.drop, at: at * EIGHTH, seconds })))
