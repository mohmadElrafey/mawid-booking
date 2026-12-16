'use client'

import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 68rem)'

function subscribe(notify: () => void) {
  const query = window.matchMedia(QUERY)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

/** Whether both sides are on screen together. Matches the `lg` breakpoint. */
export const useWide = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => true,
  )
