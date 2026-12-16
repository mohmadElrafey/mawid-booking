import { describe, expect, it } from 'vitest'
import { dayStarts, type Busy } from '@/domain/availability'
import { dayFrame } from '@/domain/frame'
import { railRows } from '@/domain/rail'
import { seedEntries } from '@/domain/seed'
import { busyFrom } from '@/domain/availability'
import { at, barber, entry, everyDay, plain } from './helpers'

const DATE = '2026-12-17'
const settings = everyDay({ from: 600, to: 720 })

function rows(busy: Busy[], serviceId = 'cut') {
  const context = { business: plain, settings, now: at(DATE, '0:00') }
  const starts = dayStarts(context, { serviceId, resourceId: 'a' }, DATE, busy)
  return railRows(starts, at(DATE, '12:00'), 30)
}

describe('the rail of times', () => {
  it('merges neighbouring stretches with the same reason', () => {
    const found = rows([{ resourceId: 'a', start: at(DATE, '10:30'), end: at(DATE, '11:30') }])
    expect(found.map(({ kind, start, end }) => [kind, start, end])).toEqual([
      ['free', at(DATE, '10:00'), at(DATE, '10:30')],
      ['closed', at(DATE, '10:30'), at(DATE, '11:30')],
      ['free', at(DATE, '11:30'), at(DATE, '12:00')],
    ])
  })

  it('lets a short service fill the step, without slivers of a few minutes', () => {
    const found = rows([{ resourceId: 'a', start: at(DATE, '10:55'), end: at(DATE, '12:00') }], 'beard')
    expect(found.map(({ kind, end }) => [kind, end])).toEqual([
      ['free', at(DATE, '10:30')],
      ['free', at(DATE, '11:00')],
      ['closed', at(DATE, '12:00')],
    ])
  })

  it('keeps a start between grid times at its full length', () => {
    const found = rows([
      { resourceId: 'a', start: at(DATE, '10:00'), end: at(DATE, '10:45') },
      { resourceId: 'a', start: at(DATE, '11:20'), end: at(DATE, '12:00') },
    ])
    expect(found.map(({ kind, start, end }) => [kind, start, end])).toEqual([
      ['closed', at(DATE, '10:00'), at(DATE, '10:45')],
      ['free', at(DATE, '10:45'), at(DATE, '11:15')],
      // Too short for a cut, then booked.
      ['closed', at(DATE, '11:15'), at(DATE, '11:30')],
      ['closed', at(DATE, '11:30'), at(DATE, '12:00')],
    ])
  })

  it('covers a real day from end to end without overlaps', () => {
    const now = at(DATE, '13:10')
    const busy = busyFrom(seedEntries('rail', now), 'barber')
    const context = { business: barber, settings: barber.defaults, now }
    for (const { id } of barber.resources) {
      const starts = dayStarts(context, { serviceId: 'cut', resourceId: id }, DATE, busy)
      const found = railRows(starts, at(DATE, '23:00'), 30)
      expect(found[0]?.start).toBe(at(DATE, '11:00'))
      expect(found.at(-1)?.end).toBe(at(DATE, '23:00'))
      found.slice(1).forEach((row, index) => expect(row.start).toBe(found[index]!.end))
    }
  })
})

describe('the frame of a day', () => {
  it('grows to show what the owner placed outside the opening hours', () => {
    const early = entry({ start: at(DATE, '9:15'), end: at(DATE, '9:45') })
    const yesterday = entry({ start: at('2026-12-16', '11:00'), end: at('2026-12-16', '11:30') })
    expect(dayFrame(plain, settings, DATE, [yesterday])).toEqual({ start: at(DATE, '10:00'), end: at(DATE, '12:00') })
    expect(dayFrame(plain, settings, DATE, [early])).toEqual({ start: at(DATE, '9:00'), end: at(DATE, '12:00') })
  })
})
