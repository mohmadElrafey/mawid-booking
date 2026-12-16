'use client'

import { useState } from 'react'
import { wallMinutes } from '@/domain/time'
import { closestSelection, type Alternative, type Selection, type Start } from '@/domain/availability'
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
  /** What the visitor chose was hidden or deleted. `selection` is then the nearest choice, with no time picked. */
  isChoiceGone: boolean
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
  // Null until the visitor chooses, so that an untouched page simply follows what is offered.
  const [chosen, setChosen] = useState<Selection | null>(null)
  const selection = closestSelection(business, chosen)
  const isReplaced =
    chosen !== null && (chosen.serviceId !== selection.serviceId || chosen.resourceId !== selection.resourceId)
  const week = useWeek(sandbox.view, business, selection, now)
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
  const pickedHere =
    pickedAt === null && suggestTime
      ? suggestedStart(starts, business.timeZone)
      : (starts.find((option) => option.start === pickedAt && option.free.length > 0) ?? null)
  const picked = isReplaced ? null : pickedHere

  function change(next: () => void) {
    next()
    setError(null)
    setReceipt(null)
    setClientKey(null)
  }

  const choose = (part: Partial<Selection>) =>
    change(() => setChosen(closestSelection(business, { ...selection, ...part })))

  async function submit(): Promise<Receipt | null> {
    if (!picked || isSending) return null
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
    isChoiceGone: !receipt && (isReplaced || error?.details.reason === 'not_offered'),
    alternatives: error?.details.alternatives ?? [],
    receipt,
    chooseService: (serviceId) => choose({ serviceId }),
    chooseResource: (resourceId) => choose({ resourceId }),
    chooseDate: (next) =>
      change(() => {
        setDate(next)
        setPickedAt(null)
      }),
    pick: (start, resourceId) =>
      change(() => {
        setPickedAt(start)
        setChosen(resourceId && selection.resourceId !== ANY ? { ...selection, resourceId } : selection)
      }),
    setName,
    submit,
    startOver: () => change(() => setPickedAt(null)),
    showReceipt: setReceipt,
  }
}
