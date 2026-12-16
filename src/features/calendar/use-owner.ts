'use client'

import { useState } from 'react'
import { BUSINESSES, findResource } from '@/domain/catalog'
import type { BusinessId, Entry, Interval, Settings } from '@/domain/types'
import { MINUTE } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import { dropEntry, putEntry, type Sandbox } from '@/features/shared/use-sandbox'
import { api, toApiError, type ApiError } from '@/lib/api'
import type { OwnerEntryInput } from '@/server/schemas'

export type Placement = Interval & { resourceId: string }
export type Notice = { tone: 'good' | 'bad'; text: string; id: number }

export type Owner = {
  notice: Notice | null
  dismiss: () => void
  move: (entry: Entry, to: Placement) => Promise<boolean>
  mark: (entry: Entry, status: 'booked' | 'arrived' | 'no_show') => Promise<boolean>
  cancel: (entry: Entry) => Promise<boolean>
  /** These two return the message instead, because an open form shows it beside the fields. */
  add: (input: OwnerEntryInput) => Promise<string | null>
  saveSettings: (settings: Settings) => Promise<string | null>
}

/** Everything the owner can do, shown at once and taken back when the server refuses. */
export function useOwner(sandbox: Sandbox, business: BusinessId): Owner {
  const { lang, t, f } = useLanguage()
  const [notice, setNotice] = useState<Notice | null>(null)
  const { id } = sandbox.view

  const tell = (tone: Notice['tone'], text: string) =>
    setNotice((last) => ({ tone, text, id: (last?.id ?? 0) + 1 }))

  function explain(error: ApiError, wasMoved = false): string {
    const { clash, reason } = error.details
    if (clash) {
      const range = f.range(clash.start, clash.end)
      if (clash.kind === 'block') return wasMoved ? t.owner.movedBackBlock(range) : t.owner.clashBlock(range)
      const who = clash.customer[lang]
      return wasMoved ? t.owner.movedBack(who, range) : t.owner.clash(who, range)
    }
    if (error.code === 'offline') return t.offline
    return reason ? `${t.errors[error.code]} ${t.reasons[reason]}.` : t.errors[error.code]
  }

  async function attempt(work: () => Promise<unknown>, wasMoved = false): Promise<boolean> {
    try {
      await work()
      return true
    } catch (error) {
      tell('bad', explain(toApiError(error), wasMoved))
      return false
    }
  }

  async function submit(work: () => Promise<unknown>): Promise<string | null> {
    try {
      await work()
      return null
    } catch (error) {
      return explain(toApiError(error))
    }
  }

  return {
    notice,
    dismiss: () => setNotice(null),
    move: async (entry, to) => {
      const durationMin = (to.end - to.start) / MINUTE
      const input = { action: 'move', resourceId: to.resourceId, start: to.start, durationMin } as const
      const moved = await attempt(
        () =>
          sandbox.run(() => api.changeEntry(id, entry.id, input), putEntry({ ...entry, ...to }), (result) =>
            putEntry(result.entry),
          ),
        true,
      )
      if (moved) {
        const who = entry.customer[lang] || t.owner.blocked
        const person = findResource(BUSINESSES[business], to.resourceId)?.name[lang] ?? ''
        tell('good', t.owner.moved(who, f.time(to.start), person))
      }
      return moved
    },
    mark: (entry, status) =>
      attempt(() =>
        sandbox.run(
          () => api.changeEntry(id, entry.id, { action: 'status', status }),
          putEntry({ ...entry, status }),
          (result) => putEntry(result.entry),
        ),
      ),
    cancel: (entry) =>
      attempt(() =>
        sandbox.run(
          () => api.changeEntry(id, entry.id, { action: 'cancel' }),
          dropEntry(entry.id),
          () => dropEntry(entry.id),
        ),
      ),
    add: (input) =>
      submit(() => sandbox.run(() => api.addEntry(id, input), null, (result) => putEntry(result.entry))),
    saveSettings: (settings) => {
      const change = (view: Sandbox['view']) => ({ ...view, settings: { ...view.settings, [business]: settings } })
      return submit(() => sandbox.run(() => api.saveSettings(id, { business, settings }), change, () => change))
    },
  }
}
