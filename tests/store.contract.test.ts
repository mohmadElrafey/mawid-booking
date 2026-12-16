import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BUSINESSES } from '@/domain/catalog'
import { NONE_RETIRED, ORIGINAL } from '@/domain/content'
import { overlaps } from '@/domain/intervals'
import { randomFrom, seedEntries } from '@/domain/seed'
import { holdEnd, isActive, MINUTE } from '@/domain/types'
import { MemoryStore } from '@/server/store/memory'
import { PostgresStore, type Sql } from '@/server/store/postgres'
import { SCHEMA } from '@/server/store/schema'
import type { Limits, Store, StoredEntry, StoredWaiting } from '@/server/store/types'
import { toView } from '@/server/views'
import { entry, minutes } from './helpers'
import { SERVER_URL, temporaryDatabase, toSql } from './server-db'

const NOW = Date.parse('2026-12-16T09:00:00Z')
const DAY = minutes(1440)
const limits: Limits = { sandboxes: 5, entries: 12, waiting: 2 }
const settings = { barber: BUSINESSES.barber.defaults, pitch: BUSINESSES.pitch.defaults }

type Driver = { name: string; open: () => Promise<{ make: (limits: Limits) => Store; close: () => Promise<void> }> }

const drivers: Driver[] = [
  { name: 'memory', open: async () => ({ make: (max) => new MemoryStore(max), close: async () => {} }) },
  {
    name: 'postgres (PGlite)',
    open: async () => {
      const db = await PGlite.create({ extensions: { btree_gist } })
      const sql: Sql = {
        query: async <Row>(text: string, params: unknown[]) => (await db.query<Row>(text, params)).rows,
        exec: async (text) => void (await db.exec(text)),
      }
      return { make: (max) => new PostgresStore(sql, max), close: () => db.close() }
    },
  },
]

// PGlite has one connection, so a real server is the stronger test of requests that run in parallel.
const serverUrl = SERVER_URL
if (serverUrl) {
  drivers.push({
    name: 'postgres (server)',
    open: async () => {
      const database = await temporaryDatabase(serverUrl)
      const pool = new Pool({ connectionString: database.url, max: 20 })
      return {
        make: (max) => new PostgresStore(toSql(pool), max),
        close: async () => {
          await pool.end()
          await database.drop()
        },
      }
    },
  })
}

it('adds the content table to a database that is already in use', async () => {
  const db = await PGlite.create({ extensions: { btree_gist } })
  const older = SCHEMA.replace(/CREATE TABLE IF NOT EXISTS mawid_content[\s\S]*?\);/, '')
  expect(older).not.toContain('mawid_content')
  await db.exec(older)
  await db.query(
    `INSERT INTO mawid_sandbox (id, settings, created_at, expires_at) VALUES ('old', $1::jsonb, now(), $2)`,
    [JSON.stringify(settings), new Date(NOW + DAY).toISOString()],
  )
  const store = new PostgresStore({
    query: async <Row>(text: string, params: unknown[]) => (await db.query<Row>(text, params)).rows,
    exec: async (text) => void (await db.exec(text)),
  })
  expect(await store.peek('old', NOW)).toEqual({ version: 1, contentVersion: 0, offerDue: false })
  const snapshot = (await store.read('old', NOW))!
  // Postgres gives the keys back in an order of its own, which must not look like a change.
  expect(toView(snapshot, 'owner', NOW).settings).toEqual(settings)
  const longer = structuredClone(ORIGINAL)
  longer.barber.defaults.bufferMin = 10
  await store.saveContent({ content: longer, retired: NONE_RETIRED }, 0, NOW)
  expect(toView((await store.read('old', NOW))!, 'owner', NOW).settings.barber.bufferMin).toBe(10)
  await store.saveSettings('old', 'barber', { ...settings.barber, saved: true })
  expect(toView((await store.read('old', NOW))!, 'owner', NOW).settings.barber).toEqual(settings.barber)
  await db.close()
}, 60_000)

let counter = 0
const unique = (prefix: string) => `${prefix}-${process.pid}-${(counter += 1)}`

function booking(from: number, length: number, patch: Partial<StoredEntry> = {}): StoredEntry {
  const id = unique('e')
  const start = NOW + minutes(from)
  return { ...entry({ start, end: start + minutes(length) }), id, token: `t-${id}`, clientKey: `k-${id}`, ...patch }
}

describe.each(drivers)('$name store', ({ open }) => {
  let driver: Awaited<ReturnType<Driver['open']>>
  let store: Store
  beforeAll(async () => {
    driver = await open()
    store = driver.make(limits)
  })
  afterAll(() => driver.close())

  async function sandbox(expiresIn = DAY, target = store) {
    const id = unique('sandbox')
    await target.createSandbox({ id, createdAt: NOW, expiresAt: NOW + expiresIn, settings }, [], NOW)
    return id
  }

  it('lets exactly one of 20 simultaneous requests take a slot', async () => {
    const id = await sandbox()
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) => store.insertEntry(id, booking(60 + (index % 3) * 5, 30), NOW)),
    )
    expect(results.filter(({ kind }) => kind === 'created')).toHaveLength(1)
    expect(results.filter(({ kind }) => kind === 'conflict')).toHaveLength(19)
    expect((await store.read(id, NOW))?.entries).toHaveLength(1)
  })

  it('never overlaps under random creates and moves at once', async () => {
    const id = await sandbox()
    const random = randomFrom('contract')
    const pick = (max: number) => Math.floor(random() * max)
    const first = [0, 100, 200, 300].map((from) => booking(from, 30, { bufferMin: 5 }))
    for (const item of first) await store.insertEntry(id, item, NOW)
    await Promise.all([
      ...Array.from({ length: 30 }, () =>
        store.insertEntry(id, booking(pick(60) * 5, 20 + pick(8) * 5, { resourceId: pick(2) ? 'a' : 'b' }), NOW),
      ),
      ...Array.from({ length: 30 }, () => {
        const start = NOW + minutes(pick(60) * 5)
        const target = { resourceId: pick(2) ? 'a' : 'b', start, end: start + minutes(30) }
        return store.updateEntry(id, first[pick(4)]!.id, target, ['booked'])
      }),
    ])
    const active = (await store.read(id, NOW))!.entries.filter(isActive)
    expect(active.length).toBeGreaterThanOrEqual(4)
    for (const a of active) {
      for (const b of active) {
        if (a.id >= b.id || a.resourceId !== b.resourceId) continue
        expect(overlaps({ start: a.start, end: holdEnd(a) }, { start: b.start, end: holdEnd(b) })).toBe(false)
      }
    }
  })

  it('returns the first result when the same request is sent again', async () => {
    const id = await sandbox()
    const request = booking(60, 30)
    const results = await Promise.all([1, 2, 3].map(() => store.insertEntry(id, { ...request, id: unique('e') }, NOW)))
    expect(results.map(({ kind }) => kind).sort()).toEqual(['created', 'replayed', 'replayed'])
    const ids = results.map((result) => ('entry' in result ? result.entry.id : null))
    expect(new Set(ids).size).toBe(1)
  })

  it('counts the buffer, and lets a hold end exactly where the next starts', async () => {
    const id = await sandbox()
    const insert = async (item: StoredEntry) => (await store.insertEntry(id, item, NOW)).kind
    expect(await insert(booking(60, 30, { bufferMin: 10 }))).toBe('created')
    expect(await insert(booking(95, 30))).toBe('conflict')
    expect(await insert(booking(100, 30))).toBe('created')
    expect(await insert(booking(40, 20, { bufferMin: 5 }))).toBe('conflict')
    expect(await insert(booking(40, 20))).toBe('created')
  })

  it('keeps resources, businesses and sandboxes apart', async () => {
    const [one, two] = [await sandbox(), await sandbox()]
    const kinds = [
      await store.insertEntry(one, booking(60, 30), NOW),
      await store.insertEntry(one, booking(60, 30, { resourceId: 'b' }), NOW),
      await store.insertEntry(one, booking(60, 30, { business: 'pitch' }), NOW),
      await store.insertEntry(two, booking(60, 30), NOW),
    ].map(({ kind }) => kind)
    expect(kinds).toEqual(['created', 'created', 'created', 'created'])
  })

  it('frees the time of cancelled and no-show entries, and refuses to bring them back over another', async () => {
    const id = await sandbox()
    const first = booking(60, 30)
    await store.insertEntry(id, first, NOW)
    expect((await store.updateEntry(id, first.id, { status: 'no_show' }, ['booked'])).kind).toBe('updated')
    expect((await store.insertEntry(id, booking(60, 30), NOW)).kind).toBe('created')
    expect((await store.updateEntry(id, first.id, { status: 'booked' }, ['no_show'])).kind).toBe('conflict')
    expect((await store.updateEntry(id, first.id, { status: 'cancelled' }, ['no_show'])).kind).toBe('updated')
    expect((await store.read(id, NOW))?.entries).toHaveLength(1)
    expect((await store.findEntryByToken(first.token, NOW))?.entry.status).toBe('cancelled')
  })

  it('moves an entry over its own old time, but leaves it in place on a conflict', async () => {
    const id = await sandbox()
    const [mine, other] = [booking(60, 30), booking(120, 30)]
    await store.insertEntry(id, mine, NOW)
    await store.insertEntry(id, other, NOW)
    const later = { start: mine.start + minutes(15), end: mine.end + minutes(15) }
    expect(await store.updateEntry(id, mine.id, later, ['booked'])).toMatchObject({ kind: 'updated', entry: later })
    const clash = { start: other.start - minutes(5), end: other.end }
    expect((await store.updateEntry(id, mine.id, clash, ['booked'])).kind).toBe('conflict')
    expect((await store.read(id, NOW))?.entries.find((item) => item.id === mine.id)).toMatchObject(later)
    expect((await store.updateEntry(id, mine.id, { status: 'arrived' }, ['cancelled'])).kind).toBe('missing')
  })

  it('raises the version on every change and only then', async () => {
    const id = await sandbox()
    const version = async () => (await store.peek(id, NOW))!.version
    const start = await version()
    await store.insertEntry(id, booking(60, 30), NOW)
    expect(await version()).toBe(start + 1)
    await store.insertEntry(id, booking(60, 30), NOW)
    expect(await version()).toBe(start + 1)
    await store.saveSettings(id, 'barber', { ...settings.barber, bufferMin: 15 })
    expect(await version()).toBe(start + 2)
    const snapshot = await store.read(id, NOW)
    expect([snapshot?.settings.barber.bufferMin, snapshot?.settings.pitch.bufferMin]).toEqual([15, 0])
  })

  it('reports when an offer has run out', async () => {
    const id = await sandbox()
    await store.insertEntry(id, booking(60, 30, { status: 'offered', offerExpiresAt: NOW + minutes(15) }), NOW)
    expect((await store.peek(id, NOW))?.offerDue).toBe(false)
    expect((await store.peek(id, NOW + minutes(15)))?.offerDue).toBe(true)
  })

  it('keeps the waiting list within its limit and changes a person only once', async () => {
    const id = await sandbox()
    const person = (): StoredWaiting => ({
      id: unique('w'),
      business: 'barber',
      date: '2026-12-18',
      serviceId: 'cut',
      resourceId: 'any',
      customer: { en: 'Nour', ar: 'نور' },
      status: 'waiting',
      entryId: null,
      createdAt: NOW,
      token: unique('token'),
      clientKey: unique('key'),
    })
    const first = person()
    expect(await store.insertWaiting(id, first, NOW)).toMatchObject(first)
    expect(await store.insertWaiting(id, { ...person(), clientKey: first.clientKey }, NOW)).toMatchObject({ id: first.id })
    await store.insertWaiting(id, person(), NOW)
    expect(await store.insertWaiting(id, person(), NOW)).toBe('full')
    const offered = { status: 'offered', entryId: 'x' } as const
    const twice = await Promise.all([1, 2].map(() => store.updateWaiting(id, first.id, offered, ['waiting'])))
    expect(twice.sort()).toEqual([false, true])
    expect((await store.findWaitingByToken(first.token, NOW))?.waiting).toMatchObject(offered)
  })

  it('limits entries per sandbox', async () => {
    const id = await sandbox()
    for (let index = 0; index < limits.entries; index += 1) await store.insertEntry(id, booking(index * 30, 30), NOW)
    expect((await store.insertEntry(id, booking(2000, 30), NOW)).kind).toBe('full')
  })

  it('expires a sandbox after its time and keeps the number of live ones in the limit', async () => {
    const small = driver.make({ ...limits, sandboxes: 2 })
    const short = await sandbox(minutes(10), small)
    expect(await small.read(short, NOW + minutes(10))).toBeNull()
    expect((await small.insertEntry(short, booking(60, 30), NOW + minutes(10))).kind).toBe('gone')
    const long = await sandbox(DAY, small)
    const longer = await sandbox(DAY + 1, small)
    const alive = await Promise.all([short, long, longer].map(async (id) => (await small.peek(id, NOW)) !== null))
    expect(alive).toEqual([false, true, true])
  })

  it('creates a sandbox once, with its whole seeded week', async () => {
    const id = unique('sandbox')
    const entries = seedEntries(id, NOW)
    const create = () =>
      store.createSandbox({ id, createdAt: NOW, expiresAt: NOW + DAY, settings }, structuredClone(entries), NOW)
    expect((await Promise.all([create(), create(), create()])).sort()).toEqual([false, false, true])
    const read = (await store.read(id, NOW))!
    const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1)
    expect([...read.entries].sort(byId)).toEqual([...entries].sort(byId))
    expect(JSON.stringify(read)).not.toContain('token')
  })

  it('publishes content once per version, and gives it to every sandbox', async () => {
    const id = await sandbox()
    const before = (await store.peek(id, NOW))!
    expect(before.contentVersion).toBe(0)
    expect(await store.readContent()).toBeNull()
    expect((await store.read(id, NOW))?.content).toBeNull()
    expect(await store.saveContent({ text: 'never' }, 3, NOW)).toBeNull()

    const save = (text: string, expected: number) => store.saveContent({ text }, expected, NOW + expected)
    const first = await Promise.all(['a', 'b', 'c'].map((text) => save(text, 0)))
    expect(first.filter(Boolean)).toHaveLength(1)
    const second = await Promise.all(['نص', 'نص'].map((text) => save(text, 1)))
    expect(second.filter(Boolean)).toEqual([{ version: 2, doc: { text: 'نص' }, savedAt: NOW + 1 }])
    expect(await save('late', 1)).toBeNull()

    expect(await store.readContent()).toEqual({ version: 2, doc: { text: 'نص' }, savedAt: NOW + 1 })
    expect(await store.peek(id, NOW)).toEqual({ ...before, contentVersion: 2 })
    expect((await store.read(id, NOW))?.content).toEqual(await store.readContent())
  })

  it('counts open demos and the bookings people made in them', async () => {
    const before = await store.countDemos(NOW)
    const id = unique('sandbox')
    const seeded = { ...entry({ start: NOW, end: NOW + minutes(30) }), id: 'seeded' }
    await store.createSandbox({ id, createdAt: NOW, expiresAt: NOW + DAY * 2, settings }, [seeded], NOW)
    await store.insertEntry(id, booking(60, 30), NOW)
    await store.insertEntry(id, booking(120, 30, { kind: 'block' }), NOW)
    const after = await store.countDemos(NOW)
    expect(after.demos).toBeGreaterThanOrEqual(Math.min(before.demos + 1, limits.sandboxes))
    expect(await store.countDemos(NOW + DAY * 2 - 1)).toEqual({ demos: 1, bookings: 1 })
  })

  it('counts hits inside a window and starts again after it', async () => {
    const key = unique('rate')
    const hit = (after: number) => store.hit(key, 2, MINUTE, NOW + after)
    expect([await hit(0), await hit(1), await hit(2), await hit(MINUTE)]).toEqual([true, true, false, true])
  })
})
