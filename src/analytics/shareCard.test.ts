import { cardLines, cardSubtitle, drawCard } from './shareCard'
import type { SessionRecord } from './types'

const base = (over: Partial<SessionRecord> = {}): SessionRecord => ({
  version: 2, id: 'x', startedAt: '2026-01-01T10:00:00Z', compositionId: 'c', compositionTitle: 'Aurora Étude', timeSignature: '4/4', source: 'camera',
  completed: true, playingSec: 125, referenceBpm: 72,
  beats: { accepted: 88, usedForTempo: 80, offPattern: 4, resyncs: 0, skipped: 1 }, patternAdherence: 0.9,
  tempo: { averageBpm: 71.6, consistency: 0.934 }, tracking: { right: 0.95, left: 0.8 }, dynamics: null,
  ...({} as object),
  ...over,
}) as unknown as SessionRecord

describe('share card', () => {
  it('shows measured figures and tags estimates', () => {
    const l = cardLines(base())
    expect(l.map((x) => x.label)).toEqual(['Played', 'Beats detected', 'Average tempo', 'Tempo consistency'])
    expect(l.find((x) => x.label === 'Average tempo')).toMatchObject({ value: '72 BPM', note: 'estimate' })
    expect(l.find((x) => x.label === 'Tempo consistency')?.value).toBe('93%')
    expect(l[0]).toMatchObject({ value: '2:05', note: 'measured' })
  })
  it('with no hands tracked shows only the playing time, never invented figures', () => {
    expect(cardLines(base({ source: 'none' }))).toHaveLength(1)
  })
  it('leaves out an estimate that is unavailable', () => {
    const l = cardLines(base({ tempo: { averageBpm: null, consistency: null } as SessionRecord['tempo'] }))
    expect(l.map((x) => x.label)).toEqual(['Played', 'Beats detected'])
  })
  it('draws title, subtitle and every figure and says estimates are estimates', () => {
    const drawn: string[] = []
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'fillText' ? (s: string) => drawn.push(s) : () => undefined), set: () => true }) as unknown as CanvasRenderingContext2D
    drawCard(ctx, base())
    expect(drawn).toContain('Aurora Étude')
    expect(drawn).toContain(cardSubtitle(base()))
    expect(drawn).toContain('72 BPM')
    expect(drawn).toContain('Average tempo (estimate)')
    expect(drawn.some((s) => /conducted with hand tracking/.test(s))).toBe(true)
  })
})
