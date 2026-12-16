'use client'

import { useState } from 'react'
import type { Selection } from '@/domain/availability'
import type { BusinessId, Entry, LocalDate, Waiting } from '@/domain/types'
import { putEntry, type Sandbox } from '@/features/shared/use-sandbox'
import { useStored } from '@/features/shared/use-stored'
import { api, newClientKey, toApiError, type ApiError } from '@/lib/api'
import type { Receipt, WaitingReceipt } from '@/server/bookings'

export type WaitingPlace = {
  /** This visitor's own place in a queue, if they joined one. */
  mine: Waiting | null
  place: number
  offer: Entry | null
  error: ApiError | null
  isBusy: boolean
  join: (selection: Selection, date: LocalDate, name: string) => Promise<void>
  accept: () => Promise<Receipt | null>
  leave: () => Promise<void>
}

function parse(stored: string | null): WaitingReceipt | null {
  const [id, token] = stored?.split(' ') ?? []
  return id && token ? { id, token } : null
}

export function useWaiting(sandbox: Sandbox, business: BusinessId): WaitingPlace {
  const { view } = sandbox
  const [stored, store] = useStored(`mawid:waiting:${view.id}:${business}`)
  const [error, setError] = useState<ApiError | null>(null)
  const [isBusy, setBusy] = useState(false)
  const receipt = parse(stored)
  const mine = view.waiting.find(({ id }) => id === receipt?.id) ?? null
  const ahead = view.waiting.filter(
    (item) =>
      mine &&
      item.business === business &&
      item.date === mine.date &&
      item.status === 'waiting' &&
      item.createdAt < mine.createdAt,
  )

  async function attempt<Result>(work: () => Promise<Result>): Promise<Result | null> {
    setBusy(true)
    setError(null)
    try {
      return await work()
    } catch (failure) {
      setError(toApiError(failure))
      return null
    } finally {
      setBusy(false)
    }
  }

  const keep = () => (current: Sandbox['view']) => current

  return {
    mine,
    place: ahead.length + 1,
    offer: view.entries.find(({ id, status }) => id === mine?.entryId && status === 'offered') ?? null,
    error,
    isBusy,
    join: async (selection, date, name) => {
      const joined = await attempt(() =>
        sandbox.run(
          () => api.joinWaiting(view.id, { business, ...selection, date, name, clientKey: newClientKey() }),
          null,
          keep,
        ),
      )
      if (joined) store(`${joined.id} ${joined.token}`)
    },
    accept: async () => {
      if (!receipt) return null
      const answer = await attempt(() =>
        sandbox.run(
          () => api.answerWaiting(receipt.token, { action: 'accept' }),
          null,
          (result) => (result.receipt ? putEntry(result.receipt.entry) : (current) => current),
        ),
      )
      if (answer) store(null)
      return answer?.receipt ?? null
    },
    leave: async () => {
      if (!receipt) return
      const left = await attempt(() =>
        sandbox.run(() => api.answerWaiting(receipt.token, { action: 'leave' }), null, keep),
      )
      if (left) store(null)
    },
  }
}
