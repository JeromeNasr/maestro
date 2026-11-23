import { act, fireEvent, render, screen } from '@testing-library/react'
import { KeyboardPanel } from '@/components/studio/KeyboardPanel'
import { PracticePanel } from '@/components/studio/PracticePanel'
import { ConductingSession } from '@/conducting/conductingSession'
import { FakeBackend } from './fakeAudio'
import { detectorFactory, ScriptedDetector } from './fakeVision'
import type { ConductingEvent, GestureSnapshot } from '@/gesture/types'

const mk = () => new ConductingSession({ createDetector: detectorFactory(new ScriptedDetector(() => ({ hands: [] }))), createBackend: () => new FakeBackend() })

describe('Studio panels without a camera', () => {
  it('tap tempo shows the tempo after three taps, via button and the T key', () => {
    const s = mk()
    const spy = vi.spyOn(s, 'tapBeat')
    spy.mockReturnValueOnce(null).mockReturnValueOnce(null).mockReturnValueOnce(96)
    render(<KeyboardPanel session={s} />)
    expect(screen.getByTestId('tap-bpm')).toHaveTextContent(/three times/i)
    fireEvent.click(screen.getByRole('button', { name: /tap beat/i }))
    fireEvent.keyDown(window, { key: 't' })
    fireEvent.keyDown(window, { key: 'T' })
    expect(screen.getByTestId('tap-bpm')).toHaveTextContent('96 BPM')
    expect(spy).toHaveBeenCalledTimes(3)
  })
  it('arrow keys move the loudness, but not while typing in a field', () => {
    const s = mk()
    const spy = vi.spyOn(s, 'setManualDynamics')
    render(<><input aria-label="x" /><KeyboardPanel session={s} /></>)
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(spy).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(screen.getByLabelText('x'), { key: 'ArrowDown' })
    expect(spy).toHaveBeenCalledTimes(1)
  })
  it('practice panel shows the run and celebrates a completed goal', () => {
    const s = mk()
    render(<PracticePanel session={s} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Clean beats' }))
    const good = { type: 'beat', confidence: 0.9, usedForTempo: true } as unknown as ConductingEvent
    const snap = { bpm: 80, tempoStability: 1 } as unknown as GestureSnapshot
    act(() => { for (let i = 0; i < 5; i++) s.practice.feed([good], snap) })
    expect(screen.getByTestId('practice-run')).toHaveTextContent('5 / 12')
    act(() => { for (let i = 0; i < 7; i++) s.practice.feed([good], snap) })
    expect(screen.getByText('Goal reached!')).toBeInTheDocument()
  })
})
