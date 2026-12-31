import { act, fireEvent, render, screen } from '@testing-library/react'
import { createStore, useSelect } from './store'
import { Link, NavLink, Router, ScrollManager, useLocation } from './router'

const Where = () => {
  const l = useLocation()
  return <p data-testid="at">{l.pathname}{l.hash}</p>
}

describe('router', () => {
  it('follows links without a reload, marks the current one, and handles hashes', async () => {
    render(<Router initialPath="/library/"><NavLink to="/library">Library</NavLink><Link to="/orchestra#brass">Brass</Link><Where /></Router>)
    expect(screen.getByTestId('at')).toHaveTextContent('/library')
    expect(screen.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(screen.getByRole('link', { name: 'Brass' }))
    expect(await screen.findByText('/orchestra#brass')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Library' })).not.toHaveAttribute('aria-current')
  })
  it('leaves modified clicks (new tab) to the browser', () => {
    render(<Router initialPath="/"><Link to="/academy">Academy</Link><Where /></Router>)
    const stop = (e: Event) => e.preventDefault() // jsdom cannot open tabs
    window.addEventListener('click', stop)
    fireEvent.click(screen.getByRole('link', { name: 'Academy' }), { ctrlKey: true })
    window.removeEventListener('click', stop)
    expect(screen.getByTestId('at')).toHaveTextContent(/^\/$/)
  })
  it('opens the right page for an address typed in capitals, or for the file itself', () => {
    for (const [typed, page] of [['/Studio', '/studio'], ['/LIBRARY/', '/library'], ['/index.html', '/']]) {
      const { unmount } = render(<Router initialPath={typed}><Where /></Router>)
      expect(screen.getByTestId('at')).toHaveTextContent(new RegExp(`^${page}$`))
      unmount()
    }
  })
  it('does not fall over a damaged end of the address', () => {
    render(<Router initialPath="/orchestra#%E0%A4%A"><ScrollManager /><Where /></Router>)
    expect(screen.getByTestId('at')).toHaveTextContent('/orchestra')
  })
  it('uses the address bar and the back button', async () => {
    window.history.replaceState(null, '', '/analytics')
    render(<Router><Link to="/academy">Academy</Link><Where /></Router>)
    fireEvent.click(screen.getByRole('link', { name: 'Academy' }))
    expect(window.location.pathname).toBe('/academy')
    await act(async () => {
      window.history.back()
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(screen.getByTestId('at')).toHaveTextContent('/analytics')
    window.history.replaceState(null, '', '/')
  })
})

describe('useSelect', () => {
  it('renders again only when the selected values change', () => {
    const store = createStore({ a: 1.02, b: 0 })
    let renders = 0
    const View = () => {
      renders++
      const v = useSelect(store, (s) => ({ a: Math.round(s.a) }))
      return <i>{v.a}</i>
    }
    render(<View />)
    const first = renders
    act(() => store.set((s) => ({ ...s, b: 5 })))
    act(() => store.set((s) => ({ ...s, a: 1.3 })))
    expect(renders).toBe(first)
    act(() => store.set((s) => ({ ...s, a: 2 })))
    expect(renders).toBe(first + 1)
    expect(screen.getByText('2')).toBeInTheDocument()
  })
})
