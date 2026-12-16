import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BUSINESSES } from '@/domain/catalog'
import { ANY, MINUTE } from '@/domain/types'
import {
  answerWaiting,
  bookOnline,
  changeBooking,
  joinWaitingList,
  readBooking,
  RACE_SIZE,
  startRace,
} from '@/server/bookings'
import { AppError } from '@/server/errors'
import { addEntry, changeEntry, saveSettings } from '@/server/owner'
import { ensureSandbox, pollSandbox, readSandbox, type Deps } from '@/server/sandbox'
import { bookingInput, settingsInput } from '@/server/schemas'
import { MemoryStore } from '@/server/store/memory'
import { at, minutes } from './helpers'

const ID = 'sandbox'
const DATE = '2026-12-17'
const settings = { barber: BUSINESSES.barber.defaults, pitch: BUSINESSES.pitch.defaults }

let clock = 0
let count = 0
let deps: Deps

beforeEach(async () => {
  clock = at(DATE, '10:00')
  deps = { store: new MemoryStore(), now: () => clock, newId: () => `id-${(count += 1)}` }
  await deps.store.createSandbox({ id: ID, createdAt: clock, expiresAt: clock + minutes(1440), settings }, [], clock)
})

const request = (time: string, patch: Partial<Parameters<typeof bookOnline>[2]> = {}) => ({
  business: 'barber' as const,
  serviceId: 'cut',
  resourceId: 'sameh',
  start: at(DATE, time),
  name: 'Nour',
  clientKey: `key-${(count += 1)}`,
  race: false,
  ...patch,
})
const book = (time: string, patch: Partial<Parameters<typeof bookOnline>[2]> = {}) =>
  bookOnline(deps, ID, request(time, patch))

async function refusal(work: Promise<unknown>): Promise<AppError> {
  const error = await work.then(
    () => null,
    (reason: unknown) => reason,
  )
  if (!(error instanceof AppError)) throw new Error(`Expected a refusal, got ${String(error)}`)
  return error
}

describe('booking online', () => {
  it('gives one of 20 callers the slot and the others real alternatives', async () => {
    const { size } = await startRace(deps, ID)
    expect(size).toBe(RACE_SIZE)
    const results = await Promise.allSettled(Array.from({ length: size }, () => book('18:30', { race: true })))
    const refused = results.flatMap((result) => (result.status === 'rejected' ? [result.reason as AppError] : []))
    expect(refused).toHaveLength(19)
    for (const error of refused) {
      expect(error.code).toBe('taken')
      expect(error.details.alternatives).toHaveLength(3)
    }
  })

  it('books the same request once, however often it is sent', async () => {
    const same = request('18:30', { resourceId: ANY })
    const receipts = await Promise.all([1, 2, 3].map(() => bookOnline(deps, ID, same)))
    expect(new Set(receipts.map(({ entry, token }) => `${entry.id}:${token}`)).size).toBe(1)
    expect((await refusal(bookOnline(deps, ID, { ...same, start: at(DATE, '20:00') }))).code).toBe('invalid')
  })

  it('spreads "anyone" over the least busy and fills every chair before refusing', async () => {
    await book('12:00', { resourceId: 'karim' })
    const names = []
    for (let index = 0; index < 4; index += 1) {
      names.push((await book('18:30', { resourceId: ANY })).entry.resourceId)
    }
    expect(names[0]).not.toBe('karim')
    expect([...names].sort()).toEqual(['hassan', 'karim', 'mina', 'sameh'])
    expect((await refusal(book('18:30', { resourceId: ANY }))).code).toBe('taken')
  })

  it('lets a crowd choosing "anyone" through once per chair', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => book('18:30', { resourceId: ANY, race: true })),
    )
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(4)
  })

  it('refuses what the rules forbid, with the reason', async () => {
    clock = at(DATE, '11:00')
    expect((await refusal(book('11:15'))).details.reason).toBe('notice')
    expect((await refusal(book('16:15'))).details.reason).toBe('break')
    expect((await refusal(book('23:30'))).details.reason).toBe('closed')
    expect((await refusal(book('18:30', { serviceId: 'nothing' }))).details.reason).toBe('not_offered')
    expect((await refusal(book('18:30', { business: 'pitch', serviceId: 'm60', resourceId: ANY }))).code).toBe('invalid')
  })

  it('limits how fast one sandbox can book', async () => {
    const codes = []
    for (let index = 0; index < 31; index += 1) codes.push((await refusal(book('9:00'))).code)
    expect(codes.at(-2)).toBe('unavailable')
    expect(codes.at(-1)).toBe('rate_limited')
  })
})

describe('a demo that does not exist', () => {
  it('is refused without storing anything, so made-up ids cannot fill the database', async () => {
    const hit = vi.spyOn(deps.store, 'hit')
    const block = { kind: 'block' as const, business: 'barber' as const, resourceId: 'sameh', start: at(DATE, '12:00') }
    const changes = [
      bookOnline(deps, 'made-up', request('18:30')),
      bookOnline(deps, 'made-up', request('18:30', { race: true })),
      startRace(deps, 'made-up'),
      joinWaitingList(deps, 'made-up', { ...request('18:30'), date: DATE }),
      addEntry(deps, 'made-up', { ...block, durationMin: 30, note: '', clientKey: 'key-made-up' }),
      changeEntry(deps, 'made-up', 'entry', { action: 'cancel' }),
      saveSettings(deps, 'made-up', { business: 'barber', settings: settings.barber }),
    ]
    for (const change of changes) expect((await refusal(change)).code).toBe('expired')
    expect(hit).not.toHaveBeenCalled()
  })
})

describe('private link', () => {
  it('moves and cancels a booking, and frees the old time', async () => {
    const { token } = await book('18:30')
    const moved = await changeBooking(deps, token, { action: 'reschedule', resourceId: 'mina', start: at(DATE, '20:00') })
    expect(moved.entry).toMatchObject({ resourceId: 'mina', start: at(DATE, '20:00') })
    await book('18:30')
    await changeBooking(deps, token, { action: 'cancel' })
    expect((await readBooking(deps, token)).entry.status).toBe('cancelled')
    expect((await refusal(changeBooking(deps, token, { action: 'cancel' }))).code).toBe('not_changeable')
  })

  it('keeps the booking where it was when the new time is taken', async () => {
    const { token, entry } = await book('18:30')
    await book('20:00')
    const error = await refusal(
      changeBooking(deps, token, { action: 'reschedule', resourceId: 'sameh', start: at(DATE, '20:00') }),
    )
    expect(error.code).toBe('taken')
    expect((await readBooking(deps, token)).entry.start).toBe(entry.start)
  })

  it('enforces the cancellation notice to the minute', async () => {
    const { token, changeUntil } = await book('18:30')
    expect(changeUntil).toBe(at(DATE, '16:30'))
    clock = changeUntil + 1
    expect((await refusal(changeBooking(deps, token, { action: 'cancel' }))).code).toBe('too_late')
    clock = changeUntil
    expect((await changeBooking(deps, token, { action: 'cancel' })).entry.status).toBe('cancelled')
  })

  it('knows nothing about a wrong token', async () => {
    expect((await refusal(readBooking(deps, 'wrong'))).code).toBe('not_found')
    expect((await refusal(readBooking(deps, ''))).code).toBe('not_found')
  })
})

describe('waiting list', () => {
  const join = (name: string) =>
    joinWaitingList(deps, ID, {
      business: 'barber',
      serviceId: 'cut',
      resourceId: 'sameh',
      date: DATE,
      name,
      clientKey: `wait-${(count += 1)}`,
    })
  const statuses = async () => (await readSandbox(deps, ID, 'owner'))!.waiting.map(({ status }) => status)

  it('holds a cancelled time for the first in line, who can take it', async () => {
    const { token } = await book('18:30')
    const first = await join('First')
    await join('Second')
    await changeBooking(deps, token, { action: 'cancel' })
    expect(await statuses()).toEqual(['offered', 'waiting'])
    expect((await refusal(book('18:30'))).code).toBe('taken')
    const { receipt } = await answerWaiting(deps, first.token, { action: 'accept' })
    expect(receipt?.entry).toMatchObject({ status: 'booked', start: at(DATE, '18:30'), offerExpiresAt: null })
    expect(await statuses()).toEqual(['accepted', 'waiting'])
  })

  it('passes the offer on when it runs out or is declined', async () => {
    const { token } = await book('18:30')
    const [first, second] = [await join('First'), await join('Second')]
    await join('Third')
    await changeBooking(deps, token, { action: 'cancel' })
    clock += 15 * MINUTE
    expect((await refusal(answerWaiting(deps, first.token, { action: 'accept' }))).code).toBe('offer_gone')
    expect(await statuses()).toEqual(['left', 'offered', 'waiting'])
    await answerWaiting(deps, second.token, { action: 'leave' })
    expect(await statuses()).toEqual(['left', 'left', 'offered'])
  })

  it('offers time the owner frees, but not time the owner takes back', async () => {
    const { entry } = await book('18:30')
    await join('First')
    await changeEntry(deps, ID, entry.id, { action: 'cancel' })
    const held = (await readSandbox(deps, ID, 'owner'))!.entries.find(({ status }) => status === 'offered')!
    await changeEntry(deps, ID, held.id, { action: 'cancel' })
    expect(await statuses()).toEqual(['waiting'])
  })
})

describe('owner', () => {
  it('refuses a move onto another booking and says who is there', async () => {
    const { entry } = await book('18:30')
    await book('20:00', { name: 'Adham' })
    const move = (time: string, durationMin = 30) =>
      changeEntry(deps, ID, entry.id, { action: 'move', resourceId: 'sameh', start: at(DATE, time), durationMin })
    const error = await refusal(move('19:30', 45))
    expect(error.details.clash).toMatchObject({ customer: { en: 'Adham' }, start: at(DATE, '20:00') })
    expect(await move('19:15')).toMatchObject({ start: at(DATE, '19:15') })
  })

  it('blocks time that customers then cannot book', async () => {
    const block = { kind: 'block' as const, business: 'barber' as const, resourceId: 'sameh', start: at(DATE, '18:00') }
    await addEntry(deps, ID, { ...block, durationMin: 60, note: 'Supplier', clientKey: 'block-key' })
    expect((await refusal(book('18:30'))).code).toBe('taken')
  })

  it('charges a pitch for the time it is moved to', async () => {
    const { entry } = await book('17:00', { business: 'pitch', serviceId: 'm60', resourceId: 'p1' })
    expect(entry.price).toBe(300)
    const moved = await changeEntry(deps, ID, entry.id, {
      action: 'move',
      resourceId: 'p3',
      start: at(DATE, '20:00'),
      durationMin: 90,
    })
    expect(moved.price).toBe(960)
  })

  it('marks arrivals and no-shows only when that is possible', async () => {
    const { entry } = await book('18:30')
    const mark = (status: 'arrived' | 'no_show') => changeEntry(deps, ID, entry.id, { action: 'status', status })
    expect((await refusal(mark('arrived'))).code).toBe('too_early')
    clock = at(DATE, '18:20')
    expect((await refusal(mark('no_show'))).code).toBe('too_early')
    expect((await mark('arrived')).status).toBe('arrived')
    clock = at(DATE, '18:40')
    expect((await mark('no_show')).status).toBe('no_show')
  })

  it('applies a new buffer to new bookings only', async () => {
    const { entry } = await book('18:30')
    await saveSettings(deps, ID, { business: 'barber', settings: { ...settings.barber, bufferMin: 15 } })
    expect((await book('19:30')).entry.bufferMin).toBe(15)
    const view = await readSandbox(deps, ID, 'owner')
    expect(view?.entries.find(({ id }) => id === entry.id)?.bufferMin).toBe(5)
  })
})

describe('what leaves the server', () => {
  it('hides names and prices from the customer view', async () => {
    await book('18:30', { name: 'Secret Name' })
    const view = await readSandbox(deps, ID, 'public')
    expect(view?.entries).toHaveLength(1)
    expect(JSON.stringify(view)).not.toMatch(/Secret Name|token|clientKey/)
    // The price list is public. What somebody paid is not.
    expect(JSON.stringify(view?.entries)).not.toMatch(/180/)
  })

  it('answers a poll only when something changed, and says when the demo is over', async () => {
    const { version } = (await pollSandbox(deps, ID, 'owner', null))!
    expect(await pollSandbox(deps, ID, 'owner', version)).toBeNull()
    await book('18:30')
    expect((await pollSandbox(deps, ID, 'owner', version))?.version).toBe(version + 1)
    clock += minutes(1440)
    expect((await refusal(pollSandbox(deps, ID, 'owner', version))).code).toBe('expired')
  })

  it('creates a visitor once, and limits new demos per address', async () => {
    const [one, two] = await Promise.all([ensureSandbox(deps, 'new', 'ip'), ensureSandbox(deps, 'new', 'ip')])
    expect(one.entries).toEqual(two.entries)
    for (let index = 0; index < 28; index += 1) await ensureSandbox(deps, `more-${index}`, 'ip')
    expect((await refusal(ensureSandbox(deps, 'too-many', 'ip'))).code).toBe('rate_limited')
    expect((await ensureSandbox(deps, 'too-many', 'other')).id).toBe('too-many')
  })
})

describe('input', () => {
  const valid = { business: 'barber', serviceId: 'cut', resourceId: 'any', start: at(DATE, '18:30'), clientKey: 'abcdefgh' }
  const nameOf = (name: string) => bookingInput.safeParse({ ...valid, name }).data?.name

  it('cleans names and refuses empty, long or disguised ones', () => {
    expect(nameOf('  نور   عادل ')).toBe('نور عادل')
    expect(nameOf('a‮b\u0000c')).toBe('abc')
    expect(nameOf(' ​ ')).toBeUndefined()
    expect(nameOf('Nour 🙂\ud83d')).toBe('Nour 🙂')
    expect(nameOf('x'.repeat(41))).toBeUndefined()
    expect(nameOf('<b>Nour</b>')).toBe('<b>Nour</b>')
  })

  it('refuses times off the 5 minute step and unknown fields', () => {
    expect(bookingInput.safeParse({ ...valid, name: 'a', start: valid.start + 1 }).success).toBe(false)
    expect(bookingInput.safeParse({ ...valid, name: 'a', price: 1 }).success).toBe(false)
  })

  it('refuses opening hours that end before they start', () => {
    const week = settings.barber.week.map((day) => ({ ...day, from: 1200, to: 600 }))
    expect(settingsInput.safeParse({ business: 'barber', settings: { week, bufferMin: 5 } }).success).toBe(false)
    expect(settingsInput.safeParse({ business: 'barber', settings: settings.barber }).success).toBe(true)
  })
})
