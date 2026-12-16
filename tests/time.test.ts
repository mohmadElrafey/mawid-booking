import { describe, expect, it } from 'vitest'
import { bookableDates, businessDate, openWindow } from '@/domain/hours'
import { addDays, isLocalDate, localDate, wallMinutes, wallToInstant } from '@/domain/time'
import { MINUTE } from '@/domain/types'
import { at, CAIRO, pitch, utc } from './helpers'

const hours = (from: number, to: number) => (to - from) / (60 * MINUTE)

describe('wall time in Cairo', () => {
  it('uses UTC+2 in winter and UTC+3 in summer', () => {
    expect(at('2026-12-17', '18:30')).toBe(utc('2026-12-17T16:30:00Z'))
    expect(at('2026-07-17', '18:30')).toBe(utc('2026-07-17T15:30:00Z'))
  })

  it('runs past midnight into the next date', () => {
    expect(at('2026-12-31', '26:00')).toBe(utc('2027-01-01T00:00:00Z'))
  })

  it('gives the spring day 23 hours and the autumn day 25', () => {
    const length = (date: string) => hours(at(date, '0:00'), at(addDays(date, 1), '0:00'))
    // Clocks jump from 00:00 to 01:00 on Friday 24 April 2026.
    expect(length('2026-04-24')).toBe(23)
    // Clocks fall back from 24:00 to 23:00 at the end of Thursday 29 October 2026.
    expect(length('2026-10-29')).toBe(25)
    expect(length('2026-10-30')).toBe(24)
  })

  it('moves a skipped time forward by the gap', () => {
    const skipped = at('2026-04-24', '0:30')
    expect(wallMinutes(skipped, CAIRO)).toBe(90)
    expect(localDate(skipped, CAIRO)).toBe('2026-04-24')
  })

  it('takes the first of two identical times', () => {
    const first = at('2026-10-29', '23:30')
    expect(first).toBe(utc('2026-10-29T20:30:00Z'))
    expect(wallMinutes(first + 60 * MINUTE, CAIRO)).toBe(wallMinutes(first, CAIRO))
  })

  it('round-trips every half hour of both change days', () => {
    for (const date of ['2026-04-23', '2026-04-24', '2026-10-29', '2026-10-30']) {
      for (let minute = 60; minute < 1380; minute += 30) {
        const instant = wallToInstant(date, minute, CAIRO)
        expect([localDate(instant, CAIRO), wallMinutes(instant, CAIRO)]).toEqual([date, minute])
      }
    }
  })

  it('rejects dates that do not exist', () => {
    expect(isLocalDate('2026-02-29')).toBe(false)
    expect(isLocalDate('2028-02-29')).toBe(true)
    expect(isLocalDate('2026-13-01')).toBe(false)
    expect(isLocalDate('tomorrow')).toBe(false)
  })
})

describe('a pitch that closes at 02:00', () => {
  const lengthOf = (date: string) => {
    const open = openWindow(pitch, pitch.defaults, date)!
    return hours(open.start, open.end)
  }

  it('is open ten hours on a normal evening, nine in spring and eleven in autumn', () => {
    expect(lengthOf('2026-12-17')).toBe(10)
    expect(lengthOf('2026-04-23')).toBe(9)
    expect(lengthOf('2026-10-29')).toBe(11)
  })

  it('counts 01:00 as part of the evening before, until it closes', () => {
    expect(businessDate(pitch, pitch.defaults, at('2026-12-18', '1:00'))).toBe('2026-12-17')
    expect(businessDate(pitch, pitch.defaults, at('2026-12-18', '2:00'))).toBe('2026-12-18')
    expect(bookableDates(pitch, pitch.defaults, at('2026-12-18', '1:00'))[0]).toBe('2026-12-17')
  })
})
