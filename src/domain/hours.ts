import { intersect, subtract } from './intervals'
import { addDays, localDate, rangeToInterval, weekday } from './time'
import type { Business, DayHours, Instant, Interval, LocalDate, Resource, Settings } from './types'

const CLOSED_DAY: DayHours = { from: 0, to: 0, closed: true, breaks: [] }

export function hoursOn(settings: Settings, date: LocalDate): DayHours {
  return settings.week[weekday(date)] ?? CLOSED_DAY
}

/** The opening hours of a date as real time, or null when closed. May end after midnight. */
export function openWindow(business: Business, settings: Settings, date: LocalDate): Interval | null {
  const hours = hoursOn(settings, date)
  return hours.closed || hours.to <= hours.from ? null : rangeToInterval(date, hours, business.timeZone)
}

export type ResourceDay = {
  open: Interval
  /** Null when the person is not working at all that day. */
  shift: Interval | null
  breaks: Interval[]
  /** Time that can be sold: the shift without the breaks. */
  working: Interval[]
}

export function resourceDay(
  business: Business,
  settings: Settings,
  resource: Resource,
  date: LocalDate,
): ResourceDay | null {
  const open = openWindow(business, settings, date)
  if (!open) return null
  const shift = resource.shift ? intersect(open, rangeToInterval(date, resource.shift, business.timeZone)) : open
  const breaks = [...hoursOn(settings, date).breaks, ...resource.breaks]
    .map((range) => intersect(open, rangeToInterval(date, range, business.timeZone)))
    .filter((range) => range !== null)
  return { open, shift, breaks, working: shift ? subtract(shift, breaks) : [] }
}

/** The business day an instant belongs to: 01:00 belongs to the evening before while it is still open. */
export function businessDate(business: Business, settings: Settings, instant: Instant): LocalDate {
  const date = localDate(instant, business.timeZone)
  const before = addDays(date, -1)
  const yesterday = openWindow(business, settings, before)
  return yesterday && instant < yesterday.end ? before : date
}

export function bookableDates(business: Business, settings: Settings, now: Instant): LocalDate[] {
  const today = businessDate(business, settings, now)
  return Array.from({ length: business.rules.horizonDays }, (_, index) => addDays(today, index))
}
