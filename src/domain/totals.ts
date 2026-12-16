import { findResource } from './catalog'
import { openWindow, resourceDay } from './hours'
import { overlaps, subtract, total } from './intervals'
import {
  holdEnd,
  isActive,
  MINUTE,
  type Business,
  type Entry,
  type Instant,
  type Interval,
  type LocalDate,
  type Settings,
} from './types'

export type Gap = Interval & { resourceId: string }

export type DayTotals = {
  /** Share of sellable time that is booked, 0 to 1. Blocked time is not sellable. */
  occupancy: number
  bookings: number
  revenue: number
  /** Free stretches still ahead that the shortest service would fit into. */
  gaps: Gap[]
  gapMinutes: number
}

export function dayTotals(
  business: Business,
  settings: Settings,
  date: LocalDate,
  entries: Entry[],
  now: Instant,
): DayTotals {
  const shortest = Math.min(...business.services.map((service) => service.durationMin)) * MINUTE
  let sellable = 0
  let booked = 0
  let revenue = 0
  let bookings = 0
  const gaps: Gap[] = []

  for (const resource of business.resources) {
    const day = resourceDay(business, settings, resource, date)
    if (!day) continue
    const own = entries.filter(
      (entry) =>
        entry.business === business.id && entry.resourceId === resource.id && isActive(entry) && overlaps(entry, day.open),
    )
    const blocks = own.filter((entry) => entry.kind === 'block')
    const appointments = own.filter((entry) => entry.kind === 'booking')
    const parts = day.working.flatMap((part) => subtract(part, blocks))
    sellable += total(parts)
    booked += total(parts) - total(parts.flatMap((part) => subtract(part, appointments)))
    const confirmed = appointments.filter((entry) => entry.status !== 'offered')
    bookings += confirmed.length
    revenue += confirmed.reduce((sum, entry) => sum + entry.price, 0)

    const holds = own.map((entry) => ({ start: entry.start, end: holdEnd(entry) }))
    for (const part of parts) {
      if (part.end <= now) continue
      for (const gap of subtract({ start: Math.max(part.start, now), end: part.end }, holds)) {
        if (gap.end - gap.start >= shortest) gaps.push({ ...gap, resourceId: resource.id })
      }
    }
  }
  // Whoever is no longer on the list has no time to sell, but the bookings made before still count.
  const open = openWindow(business, settings, date)
  for (const entry of entries) {
    const isElsewhere = entry.business === business.id && !findResource(business, entry.resourceId)
    if (!open || !isElsewhere || entry.kind !== 'booking' || entry.status === 'offered') continue
    if (!isActive(entry) || !overlaps(entry, open)) continue
    bookings += 1
    revenue += entry.price
  }

  return {
    occupancy: sellable > 0 ? Math.min(1, booked / sellable) : 0,
    bookings,
    revenue,
    gaps,
    gapMinutes: Math.round(total(gaps) / MINUTE),
  }
}
