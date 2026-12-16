import { wallMinutes } from '@/domain/time'
import { MINUTE, type Instant, type LocalDate } from '@/domain/types'
import type { Language } from '.'
import { dictionary, listed } from '.'

const LOCALE: Record<Language, string> = { en: 'en-GB', ar: 'ar-EG-u-nu-latn' }
const HOUR = 60 * MINUTE

/** Server and browser may ship different Unicode data; plain spaces keep their output the same. */
const plain = (value: string) => value.replace(/[  ]/g, ' ').replace(/[‎‏؜]/g, '')

export type Formatter = ReturnType<typeof createFormatter>

export function createFormatter(lang: Language, timeZone: string) {
  const locale = LOCALE[lang]
  const dates = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options })
  const weekdayShort = dates({ weekday: 'short' })
  const weekdayLong = dates({ weekday: 'long' })
  const dayNumber = dates({ day: 'numeric' })
  const dayFull = dates({ weekday: 'long', day: 'numeric', month: 'long' })
  const numbers = new Intl.NumberFormat(locale)
  const percents = new Intl.NumberFormat(locale, { style: 'percent' })
  const periods = lang === 'ar' ? ['ص', 'م'] : ['AM', 'PM']
  const { repeatedHour } = dictionary(lang)

  const onDate = (date: LocalDate) => new Date(`${date}T12:00:00Z`)
  /** The hour that happens twice when the clocks go back. */
  const isRepeat = (instant: Instant) =>
    wallMinutes(instant, timeZone) === wallMinutes(instant - HOUR, timeZone)

  function wall(minutes: number): string {
    const hour = Math.floor(minutes / 60) % 24
    const minute = String(minutes % 60).padStart(2, '0')
    return `${hour % 12 || 12}:${minute} ${periods[hour < 12 ? 0 : 1]}`
  }
  function time(instant: Instant): string {
    return wall(wallMinutes(instant, timeZone)) + (isRepeat(instant) ? ` (${repeatedHour})` : '')
  }
  function minutes(count: number): string {
    if (lang === 'en') return `${count} min`
    return count >= 3 && count <= 10 ? `${count} دقائق` : `${count} دقيقة`
  }

  return {
    list: (...parts: (string | false | null | undefined)[]) => listed(lang, ...parts),
    wall,
    time,
    range: (start: Instant, end: Instant) => `${time(start)} – ${time(end)}`,
    /** `6 PM`, for the edge of the calendar. */
    hour: (instant: Instant) => time(instant).replace(':00', ''),
    weekday: (date: LocalDate) => plain(weekdayShort.format(onDate(date))),
    weekdayLong: (date: LocalDate) => plain(weekdayLong.format(onDate(date))),
    dayNumber: (date: LocalDate) => plain(dayNumber.format(onDate(date))),
    day: (date: LocalDate) => plain(dayFull.format(onDate(date))),
    number: (value: number) => numbers.format(value),
    percent: (share: number) => plain(percents.format(share)),
    money: (value: number) => (lang === 'ar' ? `${numbers.format(value)} ج.م.` : `EGP ${numbers.format(value)}`),
    duration(count: number): string {
      const hours = Math.floor(count / 60)
      const rest = count % 60
      if (count <= 60 || count === 90) return minutes(count)
      if (lang === 'ar') return rest ? `${hours} س ${rest} د` : `${hours} س`
      return rest ? `${hours} h ${rest} min` : `${hours} h`
    },
  }
}
