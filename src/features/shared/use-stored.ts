'use client'

import { useCallback, useSyncExternalStore } from 'react'

const CHANGED = 'mawid:stored'

function readItem(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

/** A string kept for the browser tab. Survives a reload; works, without surviving, when storage is blocked. */
export function useStored(key: string): [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(
    useCallback((notify) => {
      window.addEventListener(CHANGED, notify)
      return () => window.removeEventListener(CHANGED, notify)
    }, []),
    () => readItem(key),
    () => null,
  )
  const store = useCallback(
    (next: string | null) => {
      try {
        if (next === null) sessionStorage.removeItem(key)
        else sessionStorage.setItem(key, next)
      } catch {
        // Private modes may refuse storage. The page still works for this visit.
      }
      window.dispatchEvent(new Event(CHANGED))
    },
    [key],
  )
  return [value, store]
}
