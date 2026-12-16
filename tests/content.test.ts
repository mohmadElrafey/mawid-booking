import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BUSINESSES } from '@/domain/catalog'
import { ORIGINAL, publish, toCatalog, type BusinessContent, type Content } from '@/domain/content'
import { overlaps } from '@/domain/intervals'
import { SEED_MAX, seedEntries } from '@/domain/seed'
import { ANY, BUSINESS_IDS, holdEnd, isActive, type Settings } from '@/domain/types'
import { contentSchema } from '@/lib/content-schema'
import { SANDBOX_LIFETIME } from '@/lib/limits'
import { answerWaiting, bookOnline, changeBooking, joinWaitingList, readBooking } from '@/server/bookings'
import { readDashboard, saveContent } from '@/server/content'
import { AppError } from '@/server/errors'
import { changeEntry, saveSettings } from '@/server/owner'
import { ensureSandbox, pollSandbox, previewSandbox, readSandbox, type Deps } from '@/server/sandbox'
import { MemoryStore } from '@/server/store/memory'
import { LIMITS } from '@/server/store/types'
import { at, minutes } from './helpers'

const DATE = '2026-12-17'

/** The original content with one business changed. */
function edited(id: 'barber' | 'pitch', edit: (content: BusinessContent) => void): Content {
  const content = structuredClone(ORIGINAL)
  edit(content[id])
  return content
}

const problems = (content: unknown) =>
  (contentSchema.safeParse(content).error?.issues ?? []).map(({ path, message }) => `${path.join('.')}: ${message}`)

describe('what may be published', () => {
  it('accepts the original data, unchanged', () => {
    expect(contentSchema.parse(ORIGINAL)).toEqual(ORIGINAL)
    expect(toCatalog({ content: ORIGINAL, retired: publish({ content: null, retired: none() }, null, 0, 1).retired })).toEqual(
      toCatalog({ content: null, retired: none() }),
    )
  })

  it('wants every text in both languages, within its length', () => {
    expect(problems(edited('barber', ({ services }) => (services[0]!.name.ar = '  ')))).toEqual([
      'barber.services.0.name.ar: required',
    ])
    expect(problems(edited('barber', ({ services }) => (services[0]!.name.en = 'x'.repeat(29))))).toHaveLength(1)
    expect(problems(edited('barber', ({ resources }) => (resources[1]!.detail.en = '')))).toEqual([
      'barber.resources.1.detail.en: bothLanguages',
    ])
    expect(problems(edited('barber', ({ resources }) => (resources[1]!.detail = { en: '', ar: '' })))).toEqual([])
  })

  it.each([5, 245, 22, 30.5, NaN])('refuses a length of %s minutes', (durationMin) => {
    expect(problems(edited('barber', ({ services }) => (services[0]!.durationMin = durationMin)))).not.toEqual([])
  })

  it.each([-1, 20_001, 99.5, NaN])('refuses a price of %s', (price) => {
    expect(problems(edited('barber', ({ services }) => (services[0]!.price = price)))).not.toEqual([])
    expect(problems(edited('pitch', ({ resources }) => (resources[0]!.rate = { base: price, peak: 1 })))).not.toEqual([])
  })

  it('refuses unknown fields, repeated ids, the reserved id and too many items', () => {
    expect(problems({ ...ORIGINAL, extra: 1 })).not.toEqual([])
    expect(problems(edited('barber', ({ services }) => (services[1]!.id = 'cut')))).not.toEqual([])
    expect(problems(edited('barber', ({ services }) => (services[4]!.id = ANY)))).not.toEqual([])
    const many = edited('barber', ({ services }) => {
      for (let index = services.length; index < 13; index += 1) services.push({ ...services[0]!, id: `new-${index}` })
    })
    expect(problems(many)).not.toEqual([])
  })

  it('refuses what would leave a visitor with a choice that leads nowhere', () => {
    expect(problems(edited('barber', ({ services }) => services.forEach((item) => (item.hidden = true))))).toContain(
      'barber.services: noService',
    )
    expect(problems(edited('pitch', (content) => (content.resources = [])))).toEqual(['pitch.resources: noResource'])
    const nobodyColours = edited('barber', ({ resources }) => {
      resources[1]!.hidden = true
      resources[3]!.hidden = true
    })
    expect(problems(nobodyColours)).toEqual(['barber.services.4.offered: notOffered'])
    expect(problems(edited('barber', ({ resources }) => (resources[0]!.serviceIds = [])))).toEqual([
      'barber.resources.0.serviceIds: offersNothing',
    ])
    expect(problems(edited('barber', ({ resources }) => (resources[0]!.serviceIds = ['cut', 'gone'])))).toEqual([
      'barber.resources.0.serviceIds: invalid',
    ])
  })

  it('refuses a week without an open day, and a day that runs into the next', () => {
    const closed = edited('barber', ({ defaults }) => defaults.week.forEach((day) => (day.closed = true)))
    expect(problems(closed)).toEqual(['barber.defaults.week: allClosed'])
    const early = edited('pitch', ({ defaults }) => (defaults.week[2] = { ...defaults.week[2]!, from: 60, to: 600 }))
    expect(problems(early)).toEqual(['pitch.defaults.week.1: runsIntoNextDay'])
  })
})

function none() {
  return { barber: { services: [], resources: [] }, pitch: { services: [], resources: [] } }
}

describe('seeding any content', () => {
  const now = Date.parse('2026-12-16T09:00:00Z')
  const week = (day: Settings['week'][number]) => Array.from({ length: 7 }, () => structuredClone(day))
  const single = (edit: (content: BusinessContent) => void) =>
    edited('barber', (content) => {
      content.services = [content.services[0]!]
      content.resources = [{ ...content.resources[1]!, breaks: [] }]
      edit(content)
    })

  const cases: Record<string, Content> = {
    'one service and one barber': single(() => {}),
    'a service longer than the day': single(({ services, defaults }) => {
      services[0]!.durationMin = 240
      defaults.week = week({ from: 600, to: 660, closed: false, breaks: [] })
    }),
    'one open day a week': single(({ defaults }) => defaults.week.forEach((day, index) => (day.closed = index !== 1))),
    'days around the clock, with a buffer across midnight': single(({ defaults, services }) => {
      services[0]!.durationMin = 10
      defaults.bufferMin = 30
      defaults.week = week({ from: 0, to: 1440, closed: false, breaks: [] })
    }),
    'breaks shorter than the buffer': single(({ defaults, resources }) => {
      defaults.bufferMin = 30
      resources[0]!.breaks = [{ from: 900, to: 915 }, { from: 960, to: 975 }]
    }),
    'the most that fits': edited('barber', (content) => {
      content.rules.horizonDays = 14
      content.services = content.services.map((service) => ({ ...service, durationMin: 10 }))
      content.resources = Array.from({ length: 8 }, (_, index) => ({ ...content.resources[1]!, id: `r${index}`, breaks: [] }))
      content.defaults.week = week({ from: 0, to: 1440, closed: false, breaks: [] })
    }),
    'one day ahead': single(({ rules }) => (rules.horizonDays = 1)),
  }

  it.each(Object.entries(cases))('%s', (_, content) => {
    expect(problems(content)).toEqual([])
    const catalog = toCatalog({ content, retired: none() })
    for (const sandbox of ['one', 'two']) {
      const entries = seedEntries(sandbox, now, catalog)
      expect(entries.length).toBeLessThanOrEqual(SEED_MAX)
      expect(new Set(entries.map(({ id }) => id)).size).toBe(entries.length)
      // This is what the database checks. One overlap would refuse the whole demo.
      const holds = entries.filter(isActive).map((entry) => ({ ...entry, end: holdEnd(entry) }))
      const clash = holds.some((a, index) =>
        holds.slice(index + 1).some((b) => a.business === b.business && a.resourceId === b.resourceId && overlaps(a, b)),
      )
      expect(clash).toBe(false)
    }
  })

  it('leaves room for the visitor', () => {
    expect(SEED_MAX).toBeLessThan(LIMITS.entries - 100)
  })
})

describe('published content on the site', () => {
  const ID = 'sandbox'
  let clock = 0
  let count = 0
  let deps: Deps

  beforeEach(async () => {
    clock = at(DATE, '10:00')
    deps = { store: new MemoryStore(), now: () => clock, newId: () => `id-${(count += 1)}` }
    // The way a sandbox was stored before there was a dashboard.
    const settings = { barber: BUSINESSES.barber.defaults, pitch: BUSINESSES.pitch.defaults }
    await deps.store.createSandbox({ id: ID, createdAt: clock, expiresAt: clock + SANDBOX_LIFETIME, settings }, [], clock)
  })

  const save = async (content: Content | null) =>
    saveContent(deps, { version: (await readDashboard(deps)).editor.version, content })
  const view = async () => (await readSandbox(deps, ID, 'owner'))!
  const book = (time: string, patch: Partial<Parameters<typeof bookOnline>[2]> = {}) =>
    bookOnline(deps, ID, {
      business: 'barber',
      serviceId: 'cut',
      resourceId: 'sameh',
      start: at(DATE, time),
      name: 'Nour',
      clientKey: `key-${(count += 1)}`,
      race: false,
      ...patch,
    })
  async function refusal(work: Promise<unknown>): Promise<AppError> {
    const error = await work.then(
      () => null,
      (reason: unknown) => reason,
    )
    if (!(error instanceof AppError)) throw new Error(`Expected a refusal, got ${String(error)}`)
    return error
  }
  const without = (serviceId: string) =>
    edited('barber', (content) => {
      content.services = content.services.filter(({ id }) => id !== serviceId)
      for (const resource of content.resources) {
        resource.serviceIds = resource.serviceIds?.filter((id) => id !== serviceId)
      }
    })

  it('is the original data until something is published', async () => {
    const { businesses, contentVersion } = await view()
    expect(contentVersion).toBe(0)
    expect(businesses.barber.services.map(({ id }) => id)).toEqual(BUSINESSES.barber.services.map(({ id }) => id))
    expect((await readDashboard(deps)).editor).toMatchObject({ version: 0, isOriginal: true, isBroken: false })
  })

  it('reaches a demo that is already open, through its poll', async () => {
    const before = await view()
    expect(await pollSandbox(deps, ID, 'owner', before.version, before.contentVersion)).toBeNull()
    await save(edited('barber', ({ services }) => (services[0]!.price = 222)))
    const after = await pollSandbox(deps, ID, 'owner', before.version, before.contentVersion)
    expect(after).toMatchObject({ version: before.version, contentVersion: 1 })
    expect(after?.businesses.barber.services[0]?.price).toBe(222)
    expect((await book('18:30')).entry.price).toBe(222)
    expect(await pollSandbox(deps, ID, 'owner', before.version + 1, 1)).toBeNull()
  })

  it('refuses the second of two saves from the same version', async () => {
    const content = edited('barber', ({ name }) => (name.en = 'First'))
    await saveContent(deps, { version: 0, content })
    expect((await refusal(saveContent(deps, { version: 0, content: null }))).code).toBe('outdated')
    expect((await view()).businesses.barber.name.en).toBe('First')
  })

  it('goes back to the original data with a new version', async () => {
    await save(edited('barber', ({ name }) => (name.en = 'Changed')))
    expect(await save(null)).toMatchObject({ version: 2, isOriginal: true })
    expect(await view()).toMatchObject({ contentVersion: 2, businesses: { barber: { name: { en: 'El Osta' } } } })
  })

  it('falls back to the original data when the stored document does not fit', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = { content: { ...ORIGINAL, barber: { ...ORIGINAL.barber, services: 'none' } }, retired: none() }
    await deps.store.saveContent(broken, 0, clock)
    expect((await view()).businesses.barber.name.en).toBe('El Osta')
    expect((await book('18:30')).entry.price).toBe(180)
    expect((await readDashboard(deps)).editor).toMatchObject({ version: 1, isBroken: true })
    expect(log).toHaveBeenCalled()
    log.mockRestore()
    expect(await save(null)).toMatchObject({ version: 2, isBroken: false })
  })

  it('does not sell what is hidden or deleted, to a stale page either', async () => {
    await save(edited('barber', ({ services }) => (services[1]!.hidden = true)))
    expect((await refusal(book('18:30', { serviceId: 'beard' }))).details.reason).toBe('not_offered')
    expect((await refusal(book('18:30', { serviceId: 'beard', resourceId: ANY }))).details.reason).toBe('not_offered')
    const join = { business: 'barber' as const, resourceId: 'sameh', date: DATE, name: 'Nour', clientKey: 'wait-key' }
    expect((await refusal(joinWaitingList(deps, ID, { ...join, serviceId: 'beard' }))).details.reason).toBe('not_offered')
    await save(without('cut'))
    expect((await refusal(book('18:30'))).details.reason).toBe('not_offered')
  })

  it('keeps a booking as it was agreed when its service and barber are edited', async () => {
    const { token, entry } = await book('18:30')
    const pricier = edited('barber', ({ services }) => Object.assign(services[0]!, { price: 500, durationMin: 60 }))
    await save(pricier)
    expect((await readBooking(deps, token)).entry).toEqual(entry)
    const moved = await changeBooking(deps, token, { action: 'reschedule', resourceId: 'sameh', start: at(DATE, '20:00') })
    expect(moved.entry).toMatchObject({ price: 180, start: at(DATE, '20:00'), end: at(DATE, '20:25') })
  })

  it('keeps the name of a deleted service and barber for as long as a demo can need it', async () => {
    const { token, entry } = await book('18:30', { serviceId: 'colour' })
    const gone = without('colour')
    gone.barber.resources = gone.barber.resources.filter(({ id }) => id !== 'sameh')
    await save(gone)
    const { business } = await readBooking(deps, token)
    expect(business.former.services.map(({ name }) => name.en)).toEqual(['Hair colour'])
    expect(business.former.resources.map(({ name }) => name.en)).toEqual(['Sameh'])
    expect((await view()).entries.find(({ id }) => id === entry.id)).toBeDefined()
    const move = changeBooking(deps, token, { action: 'reschedule', resourceId: 'mina', start: at(DATE, '20:00') })
    expect((await refusal(move)).details.reason).toBe('not_offered')
    expect((await changeBooking(deps, token, { action: 'cancel' })).entry.status).toBe('cancelled')

    clock += SANDBOX_LIFETIME + 1
    const later = await save(gone)
    expect(later.version).toBe(2)
    const published = toCatalog((await deps.store.readContent())!.doc as Parameters<typeof toCatalog>[0])
    expect(published.barber.former).toEqual({ services: [], resources: [] })
  })

  it('lets the owner shift a booking on a hidden barber, but not move another one there', async () => {
    const { entry } = await book('18:30')
    const { entry: other } = await book('18:30', { resourceId: 'mina' })
    await save(edited('barber', ({ resources }) => (resources[1]!.hidden = true)))
    const to = { action: 'move' as const, resourceId: 'sameh', durationMin: 25 }
    expect(await changeEntry(deps, ID, entry.id, { ...to, start: at(DATE, '18:45') })).toMatchObject({ price: 180 })
    const error = await refusal(changeEntry(deps, ID, other.id, { ...to, start: at(DATE, '20:00') }))
    expect(error.details.reason).toBe('not_offered')
  })

  it('lets somebody take an offer after the service was hidden', async () => {
    const { token } = await book('18:30')
    const waiting = await joinWaitingList(deps, ID, {
      business: 'barber',
      serviceId: 'cut',
      resourceId: 'sameh',
      date: DATE,
      name: 'Nour',
      clientKey: 'wait-key-2',
    })
    await changeBooking(deps, token, { action: 'cancel' })
    await save(edited('barber', ({ services }) => (services[0]!.hidden = true)))
    expect((await answerWaiting(deps, waiting.token, { action: 'accept' })).receipt?.entry.status).toBe('booked')
  })

  describe('hours', () => {
    const short = edited('barber', ({ defaults }) => {
      defaults.bufferMin = 10
      defaults.week = defaults.week.map((day) => ({ ...day, from: 720, to: 1080 }))
    })

    it('follow the dashboard while the visitor has not changed them', async () => {
      await save(short)
      expect((await view()).settings.barber).toEqual(short.barber.defaults)
      expect((await refusal(book('18:30'))).details.reason).toBe('closed')
      expect((await book('13:00')).entry.bufferMin).toBe(10)
    })

    it('stay as the visitor saved them, even when those are the original ones', async () => {
      await save(short)
      await saveSettings(deps, ID, { business: 'barber', settings: BUSINESSES.barber.defaults })
      await save(short)
      expect((await view()).settings).toEqual({ barber: BUSINESSES.barber.defaults, pitch: BUSINESSES.pitch.defaults })
      expect((await book('18:30')).entry.bufferMin).toBe(5)
    })

    it('stay for an older sandbox whose visitor had changed them before there was a mark', async () => {
      const own = { ...BUSINESSES.barber.defaults, bufferMin: 20 }
      const settings = { barber: own, pitch: BUSINESSES.pitch.defaults }
      await deps.store.createSandbox({ id: 'old', createdAt: clock, expiresAt: clock + minutes(60), settings }, [], clock)
      await save(short)
      expect((await readSandbox(deps, 'old', 'owner'))?.settings.barber).toEqual(own)
    })
  })

  it('seeds a new demo from what is published', async () => {
    await save(without('cut'))
    const { entries } = await ensureSandbox(deps, 'fresh', 'ip')
    expect(entries.length).toBeGreaterThan(50)
    expect(entries.some(({ serviceId }) => serviceId === 'cut')).toBe(false)
  })

  it('has a page to show without any storage', () => {
    const preview = previewSandbox('any-visitor', clock)
    expect(preview).toMatchObject({ version: 0, contentVersion: 0, waiting: [] })
    for (const id of BUSINESS_IDS) expect(preview.entries.some(({ business }) => business === id)).toBe(true)
  })
})
