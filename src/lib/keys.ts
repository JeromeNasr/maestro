/**
 * One rule for every shortcut in the app. The control that has the focus keeps the keys it needs, except that a control you CLICKED gives
 * Space and the letters back: after touching a slider or choosing from a list, Space must still pause and T must still tap.
 */

/** Did the focus come from the pointer (and not from the Tab key)? */
let clicked = false
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { clicked = true }, true)
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab') clicked = false }, true)
}

const NOT_TEXT = ['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color', 'image']

function needs(el: Element | null, key: string): boolean {
  if (!(el instanceof HTMLElement) || el === document.body) return false
  const tag = el.tagName
  const type = tag === 'INPUT' ? (el as HTMLInputElement).type : ''
  if (tag === 'TEXTAREA' || el.isContentEditable || (type && !NOT_TEXT.includes(type))) return true
  if (/^(Arrow|Page|Home|End)/.test(key)) return tag === 'SELECT' || type === 'range' || type === 'radio'
  if (clicked) return false
  if (key === ' ' || key === 'Enter') return type !== 'range' && (['BUTTON', 'A', 'SUMMARY', 'SELECT', 'INPUT'].includes(tag) || el.getAttribute('role') === 'button')
  return tag === 'SELECT' // letters jump to an option
}

/** Is this a fresh press of a key that nothing else needs? */
export function freeKey(e: KeyboardEvent): boolean {
  return !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !needs(e.target as Element | null, e.key)
}

/** Use the key for the page: it does not scroll, and does not also press the button that was clicked before. */
export function takeKey(e: KeyboardEvent) {
  e.preventDefault()
  const el = document.activeElement
  if (clicked && el instanceof HTMLElement && el !== document.body) el.blur()
}
