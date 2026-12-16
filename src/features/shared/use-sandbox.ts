'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Entry } from '@/domain/types'
import { fetchState, toApiError } from '@/lib/api'
import type { SandboxView, ViewKind } from '@/server/views'

const POLL_MS = 2_000
const MAX_BACKOFF_MS = 30_000

export type Connection = 'live' | 'offline' | 'expired'

type Change = (view: SandboxView) => SandboxView
type Pending = { id: number; change: Change }

export type Sandbox = {
  view: SandboxView
  connection: Connection
  /**
   * Shows `change` at once, sends the request, then keeps the server's answer.
   * When the request fails the change simply disappears, which is the rollback.
   */
  run: <Result>(request: () => Promise<Result>, change: Change | null, settle: (result: Result) => Change) => Promise<Result>
}

export const putEntry =
  (entry: Entry): Change =>
  (view) => ({ ...view, entries: [...view.entries.filter(({ id }) => id !== entry.id), entry] })

export const dropEntry =
  (entryId: string): Change =>
  (view) => ({ ...view, entries: view.entries.filter(({ id }) => id !== entryId) })

/** One sandbox shared by everything on the page: polled by version, changed optimistically. */
export function useSandbox(initial: SandboxView, kind: ViewKind): Sandbox {
  const [server, setServer] = useState(initial)
  const [pending, setPending] = useState<Pending[]>([])
  const [connection, setConnection] = useState<Connection>('live')
  const version = useRef(initial.version)
  const nextId = useRef(0)
  const poke = useRef<() => void>(() => {})

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    let failures = 0

    async function poll() {
      clearTimeout(timer)
      if (document.hidden) return
      try {
        const next = await fetchState(initial.id, kind, version.current)
        if (stopped) return
        if (next && next.version > version.current) {
          version.current = next.version
          setServer(next)
        }
        failures = 0
        setConnection('live')
      } catch (error) {
        if (stopped) return
        if (toApiError(error).code === 'expired') {
          setConnection('expired')
          return
        }
        failures += 1
        if (failures > 1) setConnection('offline')
      }
      clearTimeout(timer)
      timer = setTimeout(poll, Math.min(POLL_MS * 2 ** Math.max(failures - 1, 0), MAX_BACKOFF_MS))
    }

    /** Starts again from short waits: the reason for waiting longer may be gone. */
    const wake = () => {
      failures = 0
      void poll()
    }
    poke.current = wake
    timer = setTimeout(poll, POLL_MS)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
    }
  }, [initial.id, kind])

  const run = useCallback<Sandbox['run']>(async (request, change, settle) => {
    const id = (nextId.current += 1)
    if (change) setPending((items) => [...items, { id, change }])
    try {
      const result = await request()
      setServer(settle(result))
      return result
    } catch (error) {
      throw toApiError(error)
    } finally {
      setPending((items) => items.filter((item) => item.id !== id))
      poke.current()
    }
  }, [])

  const view = pending.reduce((current, { change }) => change(current), server)
  return { view, connection, run }
}
