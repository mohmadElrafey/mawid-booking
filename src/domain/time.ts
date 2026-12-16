import { MINUTE, type Instant, type Interval, type LocalDate, type WallMinutes, type WallRange } from './types'

const DAY = 1440 * MINUTE
const formatters = new Map<string, Intl.DateTimeFormat>()
const offsets = new Map<string, number>()

function formatter(timeZone: string): Intl.DateTimeFormat {
  let found = formatters.get(timeZone)
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    })
    formatters.set(timeZone, found)
  }
  return found
}

/** Offset from UTC in ms. Zone changes fall on quarter hours, so one lookup serves 15 minutes. */
function offsetAt(instant: Instant, timeZone: string): number {
  const bucket = Math.floor(instant / (15 * MINUTE)) * 15 * MINUTE
  const key = `${timeZone}:${bucket}`
  const cached = offsets.get(key)
  if (cached !== undefined) return cached
  const part: Record<string, number> = {}
  for (const { type, value } of formatter(timeZone).formatToParts(bucket)) part[type] = Number(value)
  const wall = Date.UTC(part.year!, part.month! - 1, part.day, part.hour, part.minute)
  const offset = wall - bucket
  if (offsets.size > 5000) offsets.clear()
  offsets.set(key, offset)
  return offset
}

function dateToUtc(date: LocalDate): number {
  return Date.parse(`${date}T00:00:00Z`)
}

/**
 * Turns a wall time into an instant. Minutes past 1440 run into the next date.
 * A time that happens twice resolves to the first one; a time skipped by the
 * clock change moves forward by the size of the gap (as `Temporal` does).
 */
export function wallToInstant(date: LocalDate, minutes: WallMinutes, timeZone: string): Instant {
  const wall = dateToUtc(date) + minutes * MINUTE
  const before = offsetAt(wall - DAY, timeZone)
  const after = offsetAt(wall + DAY, timeZone)
  const matches = [before, after]
    .map((offset) => ({ offset, instant: wall - offset }))
    .filter(({ offset, instant }) => offsetAt(instant, timeZone) === offset)
    .map(({ instant }) => instant)
  return matches.length > 0 ? Math.min(...matches) : wall - before
}

export function rangeToInterval(date: LocalDate, range: WallRange, timeZone: string): Interval {
  return {
    start: wallToInstant(date, range.from, timeZone),
    end: wallToInstant(date, range.to, timeZone),
  }
}

export function localDate(instant: Instant, timeZone: string): LocalDate {
  return new Date(instant + offsetAt(instant, timeZone)).toISOString().slice(0, 10)
}

export function wallMinutes(instant: Instant, timeZone: string): WallMinutes {
  return Math.floor(((instant + offsetAt(instant, timeZone)) % DAY) / MINUTE)
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return new Date(dateToUtc(date) + days * DAY).toISOString().slice(0, 10)
}

export function weekday(date: LocalDate): number {
  return new Date(dateToUtc(date)).getUTCDay()
}

export function isLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().startsWith(value)
}
