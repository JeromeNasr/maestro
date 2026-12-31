import { freeKey, takeKey } from './keys'

/** Puts a control on the page, focuses it with the mouse or with Tab, presses a key, and says whether the page may use that key. */
function press(html: string, key: string, how: 'mouse' | 'tab' = 'mouse', init: KeyboardEventInit = {}) {
  document.body.innerHTML = html
  const el = document.body.firstElementChild as HTMLElement
  if (how === 'mouse') el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  el.focus()
  let free: boolean | null = null
  const listen = (e: KeyboardEvent) => {
    free = freeKey(e)
    if (free) takeKey(e)
  }
  window.addEventListener('keydown', listen)
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  el.dispatchEvent(e)
  window.removeEventListener('keydown', listen)
  return { free, prevented: e.defaultPrevented, focused: document.activeElement === el }
}
const BUTTON = '<button>Concert view</button>'
const RANGE = '<input type="range">'
const SELECT = '<select><option>a</option></select>'

describe('keys the page may use', () => {
  it('a control that was clicked gives its keys back: Space pauses, letters play', () => {
    for (const html of [BUTTON, RANGE, SELECT, '<input type="checkbox">', '<input type="radio">', '<a href="#x">x</a>', '<details><summary>x</summary></details>']) {
      expect(press(html, ' ').free, html).toBe(true)
      expect(press(html, 't').free, html).toBe(true)
    }
    // and the key does not also press the button that still had the focus
    expect(press(BUTTON, ' ')).toEqual({ free: true, prevented: true, focused: false })
  })
  it('a control that was reached with Tab keeps the keys it understands', () => {
    for (const html of [BUTTON, SELECT, '<input type="checkbox">', '<input type="radio">', '<a href="#x">x</a>']) expect(press(html, ' ', 'tab').free, html).toBe(false)
    expect(press(BUTTON, 'Enter', 'tab').free).toBe(false)
    expect(press(BUTTON, 't', 'tab').free).toBe(true)
    expect(press(SELECT, 't', 'tab').free).toBe(false) // jumps to the options that begin with a t
    expect(press(RANGE, ' ', 'tab')).toEqual({ free: true, prevented: true, focused: true }) // a slider has no use for Space, and stays selected
  })
  it('arrows always belong to sliders and lists', () => {
    for (const how of ['mouse', 'tab'] as const) {
      for (const html of [RANGE, SELECT, '<input type="radio">', '<input type="number">']) expect(press(html, 'ArrowUp', how).free, html).toBe(false)
      expect(press(BUTTON, 'ArrowUp', how).free).toBe(true)
    }
    expect(press(RANGE, 'Home').free).toBe(false)
  })
  it('text is text', () => {
    for (const html of ['<input>', '<input type="search">', '<input type="number">', '<textarea></textarea>']) {
      expect(press(html, ' ').free, html).toBe(false)
      expect(press(html, 't').free, html).toBe(false)
    }
  })
  it('shortcuts of the browser and keys that are held down are not presses', () => {
    expect(press(BUTTON, 't', 'mouse', { ctrlKey: true }).free).toBe(false)
    expect(press(BUTTON, 't', 'mouse', { metaKey: true }).free).toBe(false)
    expect(press(BUTTON, 't', 'mouse', { altKey: true }).free).toBe(false)
    expect(press(BUTTON, ' ', 'mouse', { repeat: true }).free).toBe(false)
  })
})
