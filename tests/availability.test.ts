import { describe, expect, it } from 'vitest'
import { checkRules, dayStarts, nearestAlternatives, summariseDay, type Busy } from '@/domain/availability'
import { wallMinutes } from '@/domain/time'
import { ANY, MINUTE, type Business, type Settings } from '@/domain/types'
import { at, barber, CAIRO, everyDay, minutes, pitch, plain } from './helpers'

const DATE = '2026-12-17'
const before = at(DATE, '0:00')

const busy = (resourceId: string, from: string, to: string, date = DATE): Busy => ({
  resourceId,
  start: at(date, from),
  end: at(date, to),
})

function listed(
  business: Business,
  settings: Settings,
  selection: { serviceId: string; resourceId: string },
  taken: Busy[] = [],
  { date = DATE, now = before } = {},
) {
  const label = (instant: number) => {
    const minute = wallMinutes(instant, CAIRO)
    return `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`
  }
  const starts = dayStarts({ business, settings, now }, selection, date, taken)
  return {
    starts,
    free: starts.filter((start) => start.free.length > 0).map((start) => label(start.start)),
    reasonAt: (time: string) => starts.find((start) => start.start === at(date, time))?.reason,
  }
}

const morning = everyDay({ from: 600, to: 720 })
const cutWithA = { serviceId: 'cut', resourceId: 'a' }

describe('free starts in a day', () => {
  it('offers the whole opening window and nothing that would run past closing', () => {
    const { free, reasonAt } = listed(plain, morning, { serviceId: 'cut-beard', resourceId: 'a' })
    expect(free).toEqual(['10:00', '10:30', '11:00'])
    expect(reasonAt('11:30')).toBe('closing')
  })

  it('lets one appointment begin exactly when another ends', () => {
    const { free, reasonAt } = listed(plain, morning, cutWithA, [busy('a', '10:30', '11:00')])
    expect(free).toEqual(['10:00', '11:00', '11:30'])
    expect(reasonAt('10:30')).toBe('booked')
  })

  it('keeps the buffer on both sides of a booking', () => {
    const settings = { ...morning, bufferMin: 10 }
    // The existing hold already includes its own buffer, up to 11:10.
    const { free, reasonAt } = listed(plain, settings, cutWithA, [busy('a', '10:35', '11:10')])
    expect(free).toEqual(['11:30'])
    expect(reasonAt('10:00')).toBe('short')
    expect(reasonAt('11:00')).toBe('booked')
  })

  it('lets the buffer run into a break and past closing, but not the appointment', () => {
    const settings = everyDay({ from: 600, to: 720, breaks: [{ from: 630, to: 660 }] }, 15)
    const { free, reasonAt } = listed(plain, settings, cutWithA)
    expect(free).toEqual(['10:00', '11:00', '11:30'])
    expect(reasonAt('10:30')).toBe('break')
  })

  it('adds one start for a gap that the half-hour grid would waste', () => {
    const taken = [busy('a', '10:00', '10:20'), busy('a', '10:55', '12:00')]
    expect(listed(plain, morning, cutWithA, taken).free).toEqual(['10:20'])
    expect(listed(plain, morning, { serviceId: 'cut-beard', resourceId: 'a' }, taken).free).toEqual([])
  })

  it('applies past and minimum notice to the minute', () => {
    const business = { ...plain, rules: { ...plain.rules, minNoticeMin: 45 } }
    const { free, reasonAt } = listed(business, morning, cutWithA, [], { now: at(DATE, '10:15') })
    expect(reasonAt('10:00')).toBe('past')
    expect(reasonAt('10:30')).toBe('notice')
    expect(free).toEqual(['11:00', '11:30'])
  })

  it('returns nothing for a closed day', () => {
    expect(listed(plain, everyDay({ closed: true }), cutWithA).starts).toEqual([])
  })

  it('respects the shift and the services of each person', () => {
    const friday = '2026-12-18'
    const { reasonAt, free } = listed(barber, barber.defaults, { serviceId: 'cut', resourceId: 'hassan' }, [], {
      date: friday,
    })
    expect(reasonAt('12:00')).toBe('off')
    expect(free[0]).toBe('14:00')
    expect(listed(barber, barber.defaults, { serviceId: 'colour', resourceId: 'karim' }).starts).toEqual([])
  })
})

describe('anyone', () => {
  const anyone = { serviceId: 'cut', resourceId: ANY }

  it('is free while one person is free, and lists the least busy first', () => {
    const taken = [busy('a', '10:00', '11:00'), busy('b', '10:00', '10:30')]
    const { starts, free } = listed(plain, morning, anyone, taken)
    expect(free).toEqual(['10:30', '11:00', '11:30'])
    expect(starts.find(({ start }) => start === at(DATE, '10:30'))?.free).toEqual(['b'])
    expect(starts.find(({ start }) => start === at(DATE, '11:00'))?.free).toEqual(['b', 'a'])
  })

  it('keeps the listed order when both are equally busy', () => {
    expect(listed(plain, morning, anyone).starts[0]?.free).toEqual(['a', 'b'])
  })

  it('ignores load from other days', () => {
    const taken = [busy('a', '10:00', '12:00', '2026-12-16'), busy('b', '11:30', '12:00')]
    expect(listed(plain, morning, anyone, taken).starts[0]?.free).toEqual(['a', 'b'])
  })
})

describe('evenings past midnight and clock changes', () => {
  const ninety = { serviceId: 'm90', resourceId: 'p1' }

  it('sells time after midnight as part of the same evening', () => {
    const { free } = listed(pitch, pitch.defaults, ninety)
    expect(free.at(-1)).toBe('0:30')
    expect(free).toHaveLength(18)
  })

  it('blocks a start after midnight with a booking that began before it', () => {
    const { free } = listed(pitch, pitch.defaults, ninety, [busy('p1', '23:30', '25:00')])
    expect(free).not.toContain('0:30')
    expect(free.at(-1)).toBe('22:00')
  })

  it('loses two starts in spring and gains two in autumn', () => {
    const spring = '2026-04-23'
    const autumn = '2026-10-29'
    const count = (date: string) =>
      listed(pitch, pitch.defaults, ninety, [], { date, now: at(date, '0:00') }).free.length
    expect(count(spring)).toBe(16)
    expect(count(autumn)).toBe(20)
  })

  it('treats the repeated hour as two different hours', () => {
    const date = '2026-10-29'
    const first = { resourceId: 'p1', start: at(date, '23:00'), end: at(date, '23:00') + minutes(60) }
    const { starts } = listed(pitch, pitch.defaults, { serviceId: 'm60', resourceId: 'p1' }, [first], {
      date,
      now: at(date, '0:00'),
    })
    const at23 = starts.filter(({ start }) => wallMinutes(start, CAIRO) === 23 * 60)
    expect(at23.map(({ reason }) => reason)).toEqual(['booked', null])
  })

  it('keeps every slot at its real length across the change', () => {
    for (const date of ['2026-04-23', '2026-10-29']) {
      const { starts } = listed(pitch, pitch.defaults, ninety, [], { date, now: at(date, '0:00') })
      expect(starts.every(({ start, end }) => end - start === 90 * MINUTE)).toBe(true)
    }
  })
})

describe('server rule check', () => {
  const check = (time: string, resourceId = 'sameh', now = before, serviceId = 'cut') =>
    checkRules({ business: barber, settings: barber.defaults, now }, { serviceId, resourceId }, at(DATE, time))

  it('accepts a valid start and prices it', () => {
    expect(check('18:30')).toMatchObject({ date: DATE, price: 180 })
  })

  it('names the rule that was broken', () => {
    expect(check('9:00')).toEqual({ reason: 'closed' })
    expect(check('22:45')).toEqual({ reason: 'closing' })
    expect(check('16:15')).toEqual({ reason: 'break' })
    expect(check('21:00', 'karim')).toEqual({ reason: 'off' })
    expect(check('18:30', 'karim', before, 'colour')).toEqual({ reason: 'not_offered' })
    expect(check('18:30', 'nobody')).toEqual({ reason: 'not_offered' })
    expect(check('18:30', 'sameh', at(DATE, '18:10'))).toEqual({ reason: 'notice' })
    expect(check('18:30', 'sameh', at(DATE, '19:00'))).toEqual({ reason: 'past' })
    expect(check('18:30', 'sameh', at('2026-12-01', '9:00'))).toEqual({ reason: 'horizon' })
  })
})

describe('when a slot was just taken', () => {
  const context = { business: plain, settings: everyDay({ from: 600, to: 780 }), now: before }

  it('offers the same time with someone else before a later time', () => {
    const found = nearestAlternatives(context, cutWithA, DATE, at(DATE, '11:00'), [busy('a', '11:00', '11:30')])
    expect(found).toContainEqual({ start: at(DATE, '11:00'), resourceId: 'b' })
    expect(found).toHaveLength(3)
    expect(found.map(({ start }) => start)).toEqual([...found.map(({ start }) => start)].sort((a, b) => a - b))
  })

  it('returns an empty list when the day is gone', () => {
    const taken = [busy('a', '10:00', '13:00'), busy('b', '10:00', '13:00')]
    expect(nearestAlternatives(context, cutWithA, DATE, at(DATE, '11:00'), taken)).toEqual([])
  })
})

describe('day summary', () => {
  const context = { business: plain, settings: morning, now: before }

  it('reports how much is filled, and full for the chosen service', () => {
    expect(summariseDay(context, cutWithA, DATE, [busy('b', '10:00', '12:00')])).toEqual({
      date: DATE,
      state: 'open',
      filled: 0.5,
    })
    expect(summariseDay(context, cutWithA, DATE, [busy('a', '10:00', '12:00')]).state).toBe('full')
  })

  it('reports closed days', () => {
    expect(summariseDay({ ...context, settings: everyDay({ closed: true }) }, cutWithA, DATE, []).state).toBe('closed')
  })
})
