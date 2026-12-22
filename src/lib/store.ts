import { useState, useSyncExternalStore } from 'react'

/** Minimal external store: framework-agnostic core, React binding via useStore. */
export interface Store<T> {
  get(): T
  set(next: T | ((prev: T) => T)): void
  subscribe(listener: () => void): () => void
}

export function createStore<T>(initial: T): Store<T> {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(next) {
      const value = typeof next === 'function' ? (next as (p: T) => T)(state) : next
      if (Object.is(value, state)) return
      state = value
      listeners.forEach((l) => l())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** Store persisted to localStorage. All storage access is guarded (private mode, quota, SSR). */
export function createPersistentStore<T>(key: string, initial: T, revive?: (raw: unknown) => T): Store<T> {
  let start = initial
  try {
    const raw = localStorage.getItem(key)
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw)
      start = revive ? revive(parsed) : (parsed as T)
    }
  } catch {
    start = initial
  }
  const store = createStore<T>(start)
  store.subscribe(() => {
    try {
      localStorage.setItem(key, JSON.stringify(store.get()))
    } catch {
      /* persistence is best-effort */
    }
  })
  return store
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/** Remembers its last answer and returns the same object while the contents are equal, so React sees "nothing changed". */
function memoise<S>() {
  let last: { v: S } | null = null
  return (next: S): S => {
    if (last && same(last.v, next)) return last.v
    last = { v: next }
    return next
  }
}

/**
 * Re-render only when the selected part of a store changes (compared one level deep). The Studio's stores change 5–10 times a second;
 * a panel that shows whole beats per minute has no reason to be redrawn that often.
 */
export function useSelect<T, S>(store: Store<T>, select: (state: T) => S): S {
  const [keep] = useState(() => memoise<S>())
  const get = () => keep(select(store.get()))
  return useSyncExternalStore(store.subscribe, get, get)
}
