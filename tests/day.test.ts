import { describe, expect, it } from 'vitest'
import { busyFrom, dayStarts } from '@/domain/availability'
import { BUSINESSES, findResource } from '@/domain/catalog'
import { bookableDates } from '@/domain/hours'
import { toIcs } from '@/domain/ics'
import { overlaps } from '@/domain/intervals'
import { priceFor } from '@/domain/pricing'
import { seedEntries } from '@/domain/seed'
import { dayTotals } from '@/domain/totals'
import { ANY, BUSINESS_IDS, holdEnd, isActive, type Waiting } from '@/domain/types'
import { nextOffer } from '@/domain/waitlist'
import { at, entry, everyDay, pitch, plain } from './helpers'

const DATE = '2026-12-17'

describe('prices', () => {
  const price = (resourceId: string, from: string, to: string) =>
    priceFor(pitch, undefined, findResource(pitch, resourceId)!, DATE, { start: at(DATE, from), end: at(DATE, to) })

  it('charges base, peak, and each side of the line at its own rate', () => {
    expect(price('p1', '17:00', '18:00')).toBe(300)
    expect(price('p1', '20:00', '21:30')).toBe(660)
    expect(price('p1', '18:30', '19:30')).toBe(370)
  })

  it('returns to the base rate after midnight', () => {
    expect(price('p4', '23:30', '24:30')).toBe(1100)
    expect(price('p4', '24:00', '25:00')).toBe(900)
  })
})

describe('day totals', () => {
  const settings = everyDay({ from: 600, to: 720 })

  it('counts occupancy, revenue and the gaps still ahead', () => {
    const entries = [
      entry({ id: '1', start: at(DATE, '10:00'), end: at(DATE, '11:00'), price: 250 }),
      entry({ id: '2', start: at(DATE, '11:15'), end: at(DATE, '11:30'), status: 'cancelled', price: 999 }),
      entry({ id: '3', resourceId: 'b', kind: 'block', start: at(DATE, '10:00'), end: at(DATE, '12:00'), price: 0 }),
    ]
    const totals = dayTotals(plain, settings, DATE, entries, at(DATE, '11:20'))
    // Chair B is blocked, so only A's two hours count as sellable.
    expect(totals.occupancy).toBeCloseTo(0.5)
    expect(totals).toMatchObject({ bookings: 1, revenue: 250, gapMinutes: 40 })
    expect(totals.gaps).toEqual([{ resourceId: 'a', start: at(DATE, '11:20'), end: at(DATE, '12:00') }])
  })

  it('ignores gaps too short for the shortest service, and money from no-shows', () => {
    const entries = [
      entry({ id: '1', start: at(DATE, '10:15'), end: at(DATE, '12:00'), status: 'no_show' }),
      entry({ id: '2', start: at(DATE, '10:15'), end: at(DATE, '12:00') }),
      entry({ id: '3', resourceId: 'b', start: at(DATE, '10:00'), end: at(DATE, '12:00') }),
    ]
    const totals = dayTotals(plain, settings, DATE, entries, at(DATE, '9:00'))
    expect(totals.gaps).toEqual([])
    expect(totals.revenue).toBe(200)
  })
})

describe('waiting list', () => {
  const context = { business: plain, settings: everyDay({ from: 600, to: 720 }, 5), now: at(DATE, '8:00') }
  const person = (patch: Partial<Waiting>): Waiting => ({
    id: 'w1',
    business: 'barber',
    date: DATE,
    serviceId: 'cut',
    resourceId: ANY,
    customer: { en: 'Nour', ar: 'نور' },
    status: 'waiting',
    entryId: null,
    createdAt: 1,
    ...patch,
  })
  // 10:35 to 11:10 was freed on chair A; everything around it is still taken.
  const freed = { resourceId: 'a', date: DATE, start: at(DATE, '10:35'), end: at(DATE, '11:10') }
  const busy = [
    { resourceId: 'a', start: at(DATE, '10:00'), end: at(DATE, '10:35') },
    { resourceId: 'a', start: at(DATE, '11:10'), end: at(DATE, '12:00') },
    { resourceId: 'b', start: at(DATE, '10:00'), end: at(DATE, '12:00') },
  ]

  it('offers the freed time, off the grid, to the first in line', () => {
    const offer = nextOffer(context, freed, [person({ id: 'late', createdAt: 5 }), person({})], busy)
    expect(offer).toMatchObject({ resourceId: 'a', waiting: { id: 'w1' }, slot: { start: at(DATE, '10:35') } })
  })

  it('skips people whose service does not fit or who asked for someone else', () => {
    const queue = [
      person({ id: 'long', serviceId: 'cut-beard' }),
      person({ id: 'other', resourceId: 'b', createdAt: 2 }),
      person({ id: 'done', status: 'left', createdAt: 3 }),
      person({ id: 'fits', serviceId: 'beard', createdAt: 4 }),
    ]
    expect(nextOffer(context, freed, queue, busy)?.waiting.id).toBe('fits')
    expect(nextOffer(context, freed, queue.slice(0, 3), busy)).toBeNull()
  })

  it('does not offer time that is already too close', () => {
    expect(nextOffer({ ...context, now: at(DATE, '10:40') }, freed, [person({})], busy)).toBeNull()
  })
})

describe('seed', () => {
  const moments = ['2026-12-16T09:00:00Z', '2026-12-17T22:30:00Z', '2026-04-22T12:00:00Z', '2026-10-27T18:00:00Z']

  it.each(moments)('never overlaps and always has one full day (%s)', (iso) => {
    const now = Date.parse(iso)
    for (const sandbox of ['one', 'two', 'three']) {
      const entries = seedEntries(sandbox, now)
      const active = entries.filter(isActive)
      for (const a of active) {
        const clash = active.some(
          (b) =>
            a.id < b.id &&
            a.business === b.business &&
            a.resourceId === b.resourceId &&
            overlaps({ start: a.start, end: holdEnd(a) }, { start: b.start, end: holdEnd(b) }),
        )
        expect(clash).toBe(false)
      }
      for (const id of BUSINESS_IDS) {
        const business = BUSINESSES[id]
        const context = { business, settings: business.defaults, now }
        const choice = { serviceId: business.services[0]!.id, resourceId: business.allowAny ? ANY : 'p1' }
        const free = bookableDates(business, business.defaults, now).map(
          (date) => dayStarts(context, choice, date, busyFrom(entries, id)).filter((s) => s.free.length > 0).length,
        )
        expect(free.slice(2)).toContain(0)
        expect(Math.max(...free)).toBeGreaterThan(3)
      }
    }
  })

  it('is the same for the same sandbox and different for another', () => {
    const now = Date.parse(moments[0]!)
    expect(seedEntries('one', now)).toEqual(seedEntries('one', now))
    expect(seedEntries('one', now)).not.toEqual(seedEntries('two', now))
  })

  it('marks what has started as arrived or no-show and leaves the rest booked', () => {
    const now = Date.parse('2026-12-17T16:00:00Z')
    for (const item of seedEntries('one', now)) {
      expect(item.status === 'booked').toBe(item.start > now)
    }
  })
})

describe('calendar file', () => {
  const file = toIcs({
    uid: 'x1',
    start: Date.parse('2026-12-17T16:30:00Z'),
    end: Date.parse('2026-12-17T17:15:00Z'),
    createdAt: Date.parse('2026-12-16T08:00:00Z'),
    title: 'شعر ودقن مع كريم, في صالون الأسطى; والعنوان هنا طويل حتى يحتاج السطر إلى الطي مرة واحدة على الأقل',
    location: 'Dokki',
    description: 'one\ntwo\\three',
    cancelled: false,
  })

  it('writes UTC times and escapes text', () => {
    expect(file).toContain('DTSTART:20261217T163000Z\r\n')
    expect(file).toContain('DTEND:20261217T171500Z\r\n')
    expect(file).toContain('DESCRIPTION:one\\ntwo\\\\three')
    expect(file.replace(/\r\n /g, '')).toMatch(/SUMMARY:[^\r]*\\, [^\r]*\\; /)
  })

  it('keeps every line within 75 octets', () => {
    for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
  })
})
