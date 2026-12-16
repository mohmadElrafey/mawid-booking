'use client'

import { useState } from 'react'
import type { BusinessId, Instant } from '@/domain/types'
import { putEntry, type Sandbox } from '@/features/shared/use-sandbox'
import { api, newClientKey, toApiError, type ApiError } from '@/lib/api'
import type { Guard } from '@/server/store/types'

export type RaceTarget = { business: BusinessId; serviceId: string; resourceId: string; start: Instant; end: Instant }

export type Runner = { index: number; state: 'sent' | 'won' | 'lost' | 'error'; ms: number | null }

export type Race = {
  target: RaceTarget | null
  runners: Runner[]
  guard: Guard | null
  error: ApiError | null
  isRunning: boolean
  /** Resolves to the id of the entry that won, if any did. */
  run: (target: RaceTarget, nameOf: (index: number) => string) => Promise<string | null>
  close: () => void
}

/**
 * Sends many real booking requests for one slot at the same moment. Every row in the
 * result is one HTTP answer, timed from the common start to its own arrival.
 */
export function useRace(sandbox: Sandbox): Race {
  const [target, setTarget] = useState<RaceTarget | null>(null)
  const [runners, setRunners] = useState<Runner[]>([])
  const [guard, setGuard] = useState<Guard | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [isRunning, setRunning] = useState(false)

  async function run(next: RaceTarget, nameOf: (index: number) => string): Promise<string | null> {
    if (isRunning) return null
    setRunning(true)
    setError(null)
    setTarget(next)
    setRunners([])
    let winner: string | null = null
    try {
      const { size, guard: refusedBy } = await api.startRace(sandbox.view.id)
      setGuard(refusedBy)
      const indexes = Array.from({ length: size }, (_, index) => index + 1)
      setRunners(indexes.map((index) => ({ index, state: 'sent', ms: null })))
      const { business, serviceId, resourceId, start } = next
      const startedAt = performance.now()

      await Promise.all(
        indexes.map(async (index) => {
          const finish = (state: Runner['state']) => {
            const ms = Math.round(performance.now() - startedAt)
            setRunners((all) => all.map((runner) => (runner.index === index ? { index, state, ms } : runner)))
          }
          try {
            const receipt = await api.book(sandbox.view.id, {
              business,
              serviceId,
              resourceId,
              start,
              name: nameOf(index),
              clientKey: newClientKey(),
              race: true,
            })
            finish('won')
            winner = receipt.entry.id
            await sandbox.run(async () => receipt.entry, null, putEntry)
          } catch (failure) {
            finish(toApiError(failure).code === 'taken' ? 'lost' : 'error')
          }
        }),
      )
    } catch (failure) {
      setError(toApiError(failure))
    } finally {
      setRunning(false)
    }
    return winner
  }

  return {
    target,
    runners,
    guard,
    error,
    isRunning,
    run,
    close: () => {
      setTarget(null)
      setRunners([])
      setError(null)
    },
  }
}
