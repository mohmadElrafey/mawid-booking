import { openWindow } from './hours'
import { overlaps } from './intervals'
import { rangeToInterval } from './time'
import { MINUTE, type Business, type Entry, type Instant, type Interval, type LocalDate, type Settings } from './types'

const HOUR = 60 * MINUTE

/** The stretch of real time a day view draws: opening hours plus anything placed outside them, on whole hours. */
export function dayFrame(business: Business, settings: Settings, date: LocalDate, entries: Entry[]): Interval {
  const usual = business.defaults.week.find((day) => !day.closed) ?? { from: 9 * 60, to: 21 * 60 }
  const shown = openWindow(business, settings, date) ?? rangeToInterval(date, usual, business.timeZone)
  const nearby = { start: shown.start - 3 * HOUR, end: shown.end + 2 * HOUR }
  const own = entries.filter((entry) => entry.business === business.id && overlaps(entry, nearby))
  return {
    start: Math.floor(Math.min(shown.start, ...own.map((entry) => entry.start)) / HOUR) * HOUR,
    end: Math.ceil(Math.max(shown.end, ...own.map((entry) => entry.end)) / HOUR) * HOUR,
  }
}

/** The same frame without the hours that have already passed, for a customer who scrolls on a phone. */
export function upcomingFrame(frame: Interval, now: Instant): Interval {
  const hour = Math.floor(now / HOUR) * HOUR
  return hour > frame.start && hour < frame.end ? { ...frame, start: hour } : frame
}
