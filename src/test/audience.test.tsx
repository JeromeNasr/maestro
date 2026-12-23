import { act, fireEvent, render, screen } from '@testing-library/react'
import { Audience } from '@/components/studio/Audience'
import type { ConductingSession } from '@/conducting/conductingSession'
import { createStore } from '@/lib/store'

describe('Audience', () => {
  const log: string[] = []
  class FakeContext {
    currentTime = 0
    destination = {}
    createBuffer = () => ({ copyToChannel() {} })
    createBufferSource = () => ({ connect() {}, start: () => log.push('clap'), onended: null })
    close = async () => void log.push('hush')
  }
  const setup = () => {
    const audioStore = createStore({ transport: 'stopped', status: 'ready', samples: { state: 'ready' } })
    const session = { audioStore, get audioSnapshot() { return audioStore.get() } } as unknown as ConductingSession
    const go = (transport: string) => act(() => audioStore.set((s) => ({ ...s, transport })))
    return { go, ...render(<Audience session={session} />) }
  }
  beforeEach(() => { log.length = 0; vi.stubGlobal('AudioContext', FakeContext) })
  afterEach(() => vi.unstubAllGlobals())

  it('claps at the real end only, once, and Escape silences it', async () => {
    const { go } = setup()
    go('playing')
    go('stopped')
    go('playing')
    expect(log).toEqual([])
    go('finished')
    await vi.waitFor(() => expect(log).toEqual(['clap']))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(log).toEqual(['clap', 'hush'])
  })
  it('stays silent when switched off, and is released when leaving', async () => {
    const { go, unmount } = setup()
    go('finished')
    await vi.waitFor(() => expect(log).toContain('clap'))
    unmount()
    expect(log).toEqual(['clap', 'hush'])
    log.length = 0
    const again = setup()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Applause at the end' }))
    again.go('finished')
    await new Promise((r) => setTimeout(r, 50))
    expect(log).toEqual([])
  })
})
