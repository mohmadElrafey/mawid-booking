'use client'

import { useState } from 'react'
import { findResource, findService, offers } from '@/domain/catalog'
import { wallMinutes } from '@/domain/time'
import type { Alternative, Selection, Start } from '@/domain/availability'
import { ANY, type Business, type BusinessId, type Instant, type LocalDate } from '@/domain/types'
import { putEntry, type Sandbox } from '@/features/shared/use-sandbox'
import { api, newClientKey, toApiError, type ApiError } from '@/lib/api'
import type { Receipt } from '@/server/bookings'
import { firstGoodDay, useWeek, type Week } from './use-day'

const EVENING = 18 * 60 + 30

export type Booking = {
  week: Week
  selection: Selection
  date: LocalDate
  starts: Start[]
  picked: Start | null
  name: string
  isSending: boolean
  error: ApiError | null
  alternatives: Alternative[]
  receipt: Receipt | null
  chooseService: (id: string) => void
  chooseResource: (id: string) => void
  chooseDate: (date: LocalDate) => void
  pick: (start: Instant, resourceId?: string) => void
  setName: (name: string) => void
  submit: () => Promise<Receipt | null>
  startOver: () => void
  /** Shows a booking made another way, such as an accepted offer. */
  showReceipt: (receipt: Receipt) => void
}

/** `suggestTime` keeps a likely time picked until the visitor picks one, so that one tap is enough. */
type Options = { name?: string; suggestTime?: boolean }

export function initialSelection(business: Business): Selection {
  return { serviceId: business.services[0]!.id, resourceId: business.allowAny ? ANY : business.resources[0]!.id }
}

/** The free start nearest to early evening: a time people do want, with the calendar around it in view. */
function suggestedStart(starts: Start[], timeZone: string): Start | null {
  const distance = ({ start }: Start) => Math.abs(wallMinutes(start, timeZone) - EVENING)
  const free = starts.filter((option) => option.free.length > 0).sort((a, b) => distance(a) - distance(b))
  return free[0] ?? null
}

export function useBooking(
  sandbox: Sandbox,
  business: Business,
  now: Instant,
  { name: firstName = '', suggestTime = false }: Options = {},
): Booking {
  const businessId: BusinessId = business.id
  const [selection, setSelection] = useState(() => initialSelection(business))
  const week = useWeek(sandbox.view, businessId, selection, now)
  const [chosenDate, setDate] = useState(() => firstGoodDay(week))
  const date = week.days.some((day) => day.date === chosenDate) ? chosenDate : week.days[0]!.date
  const starts = week.startsOn(date)
  const [pickedAt, setPickedAt] = useState<Instant | null>(null)
  const [name, setName] = useState(firstName)
  const [isSending, setSending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  // One key per intended booking: a retry after a lost answer must not book twice.
  const [clientKey, setClientKey] = useState<string | null>(null)

  // A time the visitor chose is never swapped for another one, even when it has just been taken.
  const picked =
    pickedAt === null && suggestTime
      ? suggestedStart(starts, business.timeZone)
      : (starts.find((option) => option.start === pickedAt && option.free.length > 0) ?? null)

  function change(next: () => void) {
    next()
    setError(null)
    setReceipt(null)
    setClientKey(null)
  }

  function chooseService(serviceId: string) {
    change(() => {
      const resource = findResource(business, selection.resourceId)
      const keeps = !resource || offers(resource, serviceId)
      setSelection({ serviceId, resourceId: keeps ? selection.resourceId : ANY })
    })
  }

  async function submit(): Promise<Receipt | null> {
    if (!picked || isSending || !findService(business, selection.serviceId)) return null
    const key = clientKey ?? newClientKey()
    setClientKey(key)
    setSending(true)
    setError(null)
    try {
      const result = await sandbox.run(
        () => api.book(sandbox.view.id, { business: businessId, ...selection, start: picked.start, name, clientKey: key }),
        null,
        ({ entry }) => putEntry(entry),
      )
      setReceipt(result)
      setClientKey(null)
      return result
    } catch (failure) {
      const refused = toApiError(failure)
      setError(refused)
      if (refused.code !== 'offline') setClientKey(null)
      return null
    } finally {
      setSending(false)
    }
  }

  return {
    week,
    selection,
    date,
    starts,
    picked,
    name,
    isSending,
    error,
    alternatives: error?.details.alternatives ?? [],
    receipt,
    chooseService,
    chooseResource: (resourceId) => change(() => setSelection({ ...selection, resourceId })),
    chooseDate: (next) =>
      change(() => {
        setDate(next)
        setPickedAt(null)
      }),
    pick: (start, resourceId) =>
      change(() => {
        setPickedAt(start)
        if (resourceId && selection.resourceId !== ANY) setSelection({ ...selection, resourceId })
      }),
    setName,
    submit,
    startOver: () => change(() => setPickedAt(null)),
    showReceipt: setReceipt,
  }
}
