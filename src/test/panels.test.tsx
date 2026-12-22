import { act, fireEvent, render, screen } from '@testing-library/react'
import { KeyboardPanel, useKeyboardConducting } from '@/components/studio/KeyboardPanel'
import { GoalReached, PracticePanel } from '@/components/studio/PracticePanel'
import { ConductingSession } from '@/conducting/conductingSession'
import { FakeBackend } from './fakeAudio'
import { detectorFactory, ScriptedDetector } from './fakeVision'
import type { ConductingEvent, GestureSnapshot } from '@/gesture/types'

const mk = () => new ConductingSession({ createDetector: detectorFactory(new ScriptedDetector(() => ({ hands: [] }))), createBackend: () => new FakeBackend() })

function Keys({ s }: { s: ConductingSession }) {
  useKeyboardConducting(s)
  return <KeyboardPanel session={s} />
}

describe('Studio panels without a camera', () => {
  it('tap tempo shows the tempo after three taps, via button and the T key', () => {
    const s = mk()
    const now = vi.spyOn(performance, 'now')
    render(<Keys s={s} />)
    expect(screen.getByTestId('tap-bpm')).toHaveTextContent(/three times/i)
    now.mockReturnValue(1000)
    fireEvent.click(screen.getByRole('button', { name: /tap beat/i }))
    now.mockReturnValue(1625)
    fireEvent.keyDown(window, { key: 't' })
    now.mockReturnValue(2250)
    fireEvent.keyDown(window, { key: 'T' })
    now.mockRestore()
    expect(screen.getByTestId('tap-bpm')).toHaveTextContent('96 BPM')
  })
  it('while music plays the arrow keys move the loudness, but not while typing in a field', () => {
    const s = mk()
    const spy = vi.spyOn(s, 'setManualDynamics')
    render(<><input aria-label="x" /><Keys s={s} /></>)
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(spy).not.toHaveBeenCalled() // nothing plays: the arrows scroll the page
    vi.spyOn(s, 'transport', 'get').mockReturnValue('playing')
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(spy).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(screen.getByLabelText('x'), { key: 'ArrowDown' })
    expect(spy).toHaveBeenCalledTimes(1)
  })
  it('practice panel shows the run and celebrates a completed goal', () => {
    const s = mk()
    render(<><PracticePanel session={s} /><GoalReached session={s} /></>)
    fireEvent.click(screen.getByRole('radio', { name: 'Clean beats' }))
    const good = { type: 'beat', confidence: 0.9, usedForTempo: true } as unknown as ConductingEvent
    const snap = { bpm: 80, tempoStability: 1 } as unknown as GestureSnapshot
    act(() => { for (let i = 0; i < 5; i++) s.practice.feed([good], snap) })
    expect(screen.getByTestId('practice-run')).toHaveTextContent('5 / 12')
    act(() => { for (let i = 0; i < 7; i++) s.practice.feed([good], snap) })
    expect(screen.getByText('Goal reached!')).toBeInTheDocument()
  })
})
