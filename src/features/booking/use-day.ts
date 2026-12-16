'use client'

import { useMemo } from 'react'
import { busyFrom, dayStarts, summariseDay, type DaySummary, type Selection, type Start } from '@/domain/availability'
import { BUSINESSES } from '@/domain/catalog'
import { bookableDates } from '@/domain/hours'
import type { Business, BusinessId, Instant, LocalDate, Settings } from '@/domain/types'
import type { SandboxView } from '@/server/views'

export type Week = { business: Business; settings: Settings; days: DaySummary[]; startsOn: (date: LocalDate) => Start[] }

/**
 * The same engine the server uses, run on the shared state, so every tap answers at
 * once. `ignoreEntryId` leaves out the booking that is being moved.
 */
export function useWeek(
  view: SandboxView,
  businessId: BusinessId,
  { serviceId, resourceId }: Selection,
  now: Instant,
  ignoreEntryId?: string,
): Week {
  const { entries, settings: all } = view
  return useMemo(() => {
    const business = BUSINESSES[businessId]
    const settings = all[businessId]
    const context = { business, settings, now }
    const selection = { serviceId, resourceId }
    const busy = busyFrom(
      entries.filter(({ id }) => id !== ignoreEntryId),
      businessId,
    )
    return {
      business,
      settings,
      days: bookableDates(business, settings, now).map((date) => summariseDay(context, selection, date, busy)),
      startsOn: (date) => dayStarts(context, selection, date, busy),
    }
  }, [entries, all, businessId, serviceId, resourceId, now, ignoreEntryId])
}

/** Opens on the first day with a real choice of times, so late visitors do not land on an empty evening. */
export function firstGoodDay(week: Week): LocalDate {
  const count = (date: LocalDate) => week.startsOn(date).filter((start) => start.free.length > 0).length
  const open = week.days.find(({ date }) => count(date) >= 2) ?? week.days.find(({ state }) => state === 'open')
  return (open ?? week.days[0]!).date
}
