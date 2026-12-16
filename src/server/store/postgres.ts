import {
  holdEnd,
  type BusinessId,
  type Entry,
  type EntryKind,
  type EntrySource,
  type EntryStatus,
  type Instant,
  type Text,
  type Waiting,
  type WaitStatus,
} from '@/domain/types'
import { SCHEMA } from './schema'
import {
  LIMITS,
  type AllSettings,
  type ContentRow,
  type DemoCount,
  type EntryChange,
  type InsertResult,
  type Limits,
  type NewSandbox,
  type Snapshot,
  type Store,
  type StoredEntry,
  type StoredSettings,
  type StoredWaiting,
  type UpdateResult,
} from './types'

/** The little that is needed from a client, so that `pg` and PGlite are interchangeable. */
export interface Sql {
  query<Row>(text: string, params: unknown[]): Promise<Row[]>
  /** Runs several statements in one message. */
  exec(text: string): Promise<void>
}

type Time = Date | string

type EntryRow = {
  id: string
  business: BusinessId
  resource_id: string
  kind: EntryKind
  status: EntryStatus
  source: EntrySource
  starts_at: Time
  ends_at: Time
  buffer_min: number
  service_id: string | null
  customer: Text
  price: number
  created_at: Time
  offer_expires_at: Time | null
  token: string
  client_key: string
}

type WaitingRow = {
  id: string
  business: BusinessId
  day: string
  service_id: string
  resource_id: string
  customer: Text
  status: WaitStatus
  entry_id: string | null
  created_at: Time
  token: string
  client_key: string
}

type ContentRecord = { version: number; doc: unknown; updated_at: Time }

/** One row holds everything that is published. */
const CONTENT_ID = 'site'

const iso = (instant: Instant) => new Date(instant).toISOString()
const ms = (time: Time): Instant => new Date(time).getTime()

const toEntry = (row: Omit<EntryRow, 'token' | 'client_key'>): Entry => ({
  id: row.id,
  business: row.business,
  resourceId: row.resource_id,
  kind: row.kind,
  status: row.status,
  source: row.source,
  start: ms(row.starts_at),
  end: ms(row.ends_at),
  bufferMin: row.buffer_min,
  serviceId: row.service_id,
  customer: row.customer,
  price: row.price,
  createdAt: ms(row.created_at),
  offerExpiresAt: row.offer_expires_at === null ? null : ms(row.offer_expires_at),
})

const toContent = (row: ContentRecord): ContentRow => ({
  version: row.version,
  doc: row.doc,
  savedAt: ms(row.updated_at),
})

const toStoredEntry = (row: EntryRow): StoredEntry => ({
  ...toEntry(row),
  token: row.token,
  clientKey: row.client_key,
})

const toWaiting = (row: Omit<WaitingRow, 'token' | 'client_key'>): Waiting => ({
  id: row.id,
  business: row.business,
  date: row.day,
  serviceId: row.service_id,
  resourceId: row.resource_id,
  customer: row.customer,
  status: row.status,
  entryId: row.entry_id,
  createdAt: ms(row.created_at),
})

const toStoredWaiting = (row: WaitingRow): StoredWaiting => ({
  ...toWaiting(row),
  token: row.token,
  clientKey: row.client_key,
})

const ENTRY_COLUMNS = `id, business, resource_id, kind, status, source, starts_at, ends_at, hold_until, buffer_min,
  service_id, customer, price, created_at, offer_expires_at, token, client_key`

const ENTRY_RECORD = `id text, business text, resource_id text, kind text, status text, source text,
  starts_at timestamptz, ends_at timestamptz, hold_until timestamptz, buffer_min integer, service_id text,
  customer jsonb, price integer, created_at timestamptz, offer_expires_at timestamptz, token text, client_key text`

const toRecord = (entry: StoredEntry) => ({
  id: entry.id,
  business: entry.business,
  resource_id: entry.resourceId,
  kind: entry.kind,
  status: entry.status,
  source: entry.source,
  starts_at: iso(entry.start),
  ends_at: iso(entry.end),
  hold_until: iso(holdEnd(entry)),
  buffer_min: entry.bufferMin,
  service_id: entry.serviceId,
  customer: entry.customer,
  price: entry.price,
  created_at: iso(entry.createdAt),
  offer_expires_at: entry.offerExpiresAt === null ? null : iso(entry.offerExpiresAt),
  token: entry.token,
  client_key: entry.clientKey,
})

const EXCLUSION_VIOLATION = '23P01'
const RETRYABLE = ['40P01', '40001']
const ATTEMPTS = 4

const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''

export class PostgresStore implements Store {
  readonly guard = 'database'
  private ready: Promise<void> | null = null

  constructor(
    private readonly sql: Sql,
    private readonly limits: Limits = LIMITS,
  ) {}

  async createSandbox(sandbox: NewSandbox, entries: Entry[], now: Instant): Promise<boolean> {
    await this.query('DELETE FROM mawid_sandbox WHERE expires_at <= $1', [iso(now)])
    await this.query(`DELETE FROM mawid_rate WHERE since < $1::timestamptz - interval '1 day'`, [iso(now)])
    await this.query(
      `DELETE FROM mawid_sandbox WHERE id IN (
         SELECT id FROM mawid_sandbox ORDER BY expires_at
         LIMIT GREATEST(0, (SELECT count(*) FROM mawid_sandbox) - $1::integer + 1)
       )`,
      [this.limits.sandboxes],
    )
    const records = entries.map((entry) => toRecord({ ...entry, token: '', clientKey: `seed:${entry.id}` }))
    const [result] = await this.query<{ made: number }>(
      `WITH made AS (
         INSERT INTO mawid_sandbox (id, settings, created_at, expires_at) VALUES ($1, $2::jsonb, $3, $4)
         ON CONFLICT (id) DO NOTHING RETURNING id
       ), filled AS (
         INSERT INTO mawid_entry (sandbox_id, ${ENTRY_COLUMNS})
         SELECT made.id, item.* FROM made, jsonb_to_recordset($5::jsonb) AS item (${ENTRY_RECORD})
       )
       SELECT count(*)::integer AS made FROM made`,
      [sandbox.id, JSON.stringify(sandbox.settings), iso(sandbox.createdAt), iso(sandbox.expiresAt), JSON.stringify(records)],
    )
    return result?.made === 1
  }

  async peek(id: string, now: Instant) {
    const [row] = await this.query<{ version: number; content_version: number; offer_due: boolean }>(
      `SELECT version::integer AS version,
       coalesce((SELECT version FROM mawid_content WHERE id = '${CONTENT_ID}'), 0) AS content_version,
       EXISTS (
         SELECT 1 FROM mawid_entry e
         WHERE e.sandbox_id = s.id AND e.status = 'offered' AND e.offer_expires_at <= $2
       ) AS offer_due
       FROM mawid_sandbox s WHERE id = $1 AND expires_at > $2`,
      [id, iso(now)],
    )
    return row ? { version: row.version, contentVersion: row.content_version, offerDue: row.offer_due } : null
  }

  async read(id: string, now: Instant): Promise<Snapshot | null> {
    // One statement, so the version always matches the rows that come with it.
    const [row] = await this.query<{
      id: string
      version: number
      settings: AllSettings
      created_at: Time
      expires_at: Time
      entries: EntryRow[]
      waiting: WaitingRow[]
      content: ContentRecord | null
    }>(
      `SELECT s.id, s.version::integer AS version, s.settings, s.created_at, s.expires_at,
         (SELECT coalesce(json_agg(e ORDER BY e.starts_at, e.id), '[]'::json) FROM mawid_entry e
          WHERE e.sandbox_id = s.id AND e.status <> 'cancelled') AS entries,
         (SELECT coalesce(json_agg(w ORDER BY w.created_at, w.id), '[]'::json) FROM mawid_waiting w
          WHERE w.sandbox_id = s.id) AS waiting,
         (SELECT to_json(c) FROM mawid_content c WHERE c.id = '${CONTENT_ID}') AS content
       FROM mawid_sandbox s WHERE s.id = $1 AND s.expires_at > $2`,
      [id, iso(now)],
    )
    if (!row) return null
    return {
      id: row.id,
      version: row.version,
      settings: row.settings,
      createdAt: ms(row.created_at),
      expiresAt: ms(row.expires_at),
      entries: row.entries.map(toEntry),
      waiting: row.waiting.map(toWaiting),
      content: row.content && toContent(row.content),
    }
  }

  async saveSettings(id: string, business: BusinessId, settings: StoredSettings): Promise<boolean> {
    const rows = await this.query(
      `UPDATE mawid_sandbox SET settings = jsonb_set(settings, ARRAY[$2::text], $3::jsonb), version = version + 1
       WHERE id = $1 RETURNING id`,
      [id, business, JSON.stringify(settings)],
    )
    return rows.length > 0
  }

  async insertEntry(id: string, entry: StoredEntry, now: Instant): Promise<InsertResult> {
    // `ON CONFLICT DO NOTHING` without a target covers the exclusion constraint as well as the
    // unique key. It also makes Postgres insert speculatively, so a crowd that wants one slot gets
    // a plain "no row" instead of deadlocks between waiting transactions.
    const [created] = await this.query<EntryRow>(
      `WITH made AS (
         INSERT INTO mawid_entry (sandbox_id, ${ENTRY_COLUMNS})
         SELECT s.id, item.* FROM mawid_sandbox s, jsonb_to_recordset($2::jsonb) AS item (${ENTRY_RECORD})
         WHERE s.id = $1 AND s.expires_at > $3
           AND (SELECT count(*) FROM mawid_entry e WHERE e.sandbox_id = $1) < $4
         ON CONFLICT DO NOTHING RETURNING *
       ), bumped AS (
         UPDATE mawid_sandbox SET version = version + 1 WHERE id IN (SELECT sandbox_id FROM made)
       )
       SELECT * FROM made`,
      [id, JSON.stringify([toRecord(entry)]), iso(now), this.limits.entries],
    )
    if (created) return { kind: 'created', entry: toStoredEntry(created) }

    const [same] = await this.query<EntryRow>(
      'SELECT * FROM mawid_entry WHERE sandbox_id = $1 AND client_key = $2',
      [id, entry.clientKey],
    )
    if (same) return { kind: 'replayed', entry: toStoredEntry(same) }
    const [room] = await this.query<{ used: number }>(
      `SELECT (SELECT count(*)::integer FROM mawid_entry WHERE sandbox_id = s.id) AS used
       FROM mawid_sandbox s WHERE id = $1 AND expires_at > $2`,
      [id, iso(now)],
    )
    if (!room) return { kind: 'gone' }
    return { kind: room.used >= this.limits.entries ? 'full' : 'conflict' }
  }

  async updateEntry(
    id: string,
    entryId: string,
    change: EntryChange,
    onlyFrom: EntryStatus[],
  ): Promise<UpdateResult> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const [row] = await this.query<EntryRow>(
          `WITH changed AS (
             UPDATE mawid_entry SET
               resource_id = coalesce($4, resource_id),
               starts_at = coalesce($5, starts_at),
               ends_at = coalesce($6, ends_at),
               hold_until = coalesce($6, ends_at) + buffer_min * interval '1 minute',
               status = coalesce($7, status),
               price = coalesce($8, price),
               offer_expires_at = CASE WHEN coalesce($7, status) = 'offered' THEN offer_expires_at END
             WHERE sandbox_id = $1 AND id = $2 AND status = ANY(string_to_array($3, ','))
             RETURNING *
           ), bumped AS (
             UPDATE mawid_sandbox SET version = version + 1 WHERE id IN (SELECT sandbox_id FROM changed)
           )
           SELECT * FROM changed`,
          [
            id,
            entryId,
            onlyFrom.join(','),
            change.resourceId ?? null,
            change.start === undefined ? null : iso(change.start),
            change.end === undefined ? null : iso(change.end),
            change.status ?? null,
            change.price ?? null,
          ],
        )
        return row ? { kind: 'updated', entry: toStoredEntry(row) } : { kind: 'missing' }
      } catch (error) {
        if (codeOf(error) === EXCLUSION_VIOLATION) return { kind: 'conflict' }
        if (!RETRYABLE.includes(codeOf(error)) || attempt === ATTEMPTS) throw error
      }
    }
  }

  async findEntryByToken(token: string, now: Instant) {
    if (!token) return null
    const [row] = await this.query<EntryRow & { sandbox_id: string }>(
      `SELECT e.* FROM mawid_entry e JOIN mawid_sandbox s ON s.id = e.sandbox_id
       WHERE e.token = $1 AND e.token <> '' AND s.expires_at > $2`,
      [token, iso(now)],
    )
    return row ? { sandboxId: row.sandbox_id, entry: toStoredEntry(row) } : null
  }

  async insertWaiting(id: string, waiting: StoredWaiting, now: Instant): Promise<StoredWaiting | 'full' | 'gone'> {
    const [row] = await this.query<WaitingRow>(
      `WITH made AS (
         INSERT INTO mawid_waiting
           (sandbox_id, id, business, day, service_id, resource_id, customer, status, entry_id, created_at, token, client_key)
         SELECT s.id, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10::timestamptz, $11, $12 FROM mawid_sandbox s
         WHERE s.id = $1 AND s.expires_at > $13::timestamptz
           AND (SELECT count(*) FROM mawid_waiting w WHERE w.sandbox_id = $1) < $14
         ON CONFLICT DO NOTHING RETURNING *
       ), bumped AS (
         UPDATE mawid_sandbox SET version = version + 1 WHERE id IN (SELECT sandbox_id FROM made)
       )
       SELECT * FROM made`,
      [
        id,
        waiting.id,
        waiting.business,
        waiting.date,
        waiting.serviceId,
        waiting.resourceId,
        JSON.stringify(waiting.customer),
        waiting.status,
        waiting.entryId,
        iso(waiting.createdAt),
        waiting.token,
        waiting.clientKey,
        iso(now),
        this.limits.waiting,
      ],
    )
    if (row) return toStoredWaiting(row)
    const [same] = await this.query<WaitingRow>(
      'SELECT * FROM mawid_waiting WHERE sandbox_id = $1 AND client_key = $2',
      [id, waiting.clientKey],
    )
    if (same) return toStoredWaiting(same)
    return (await this.peek(id, now)) ? 'full' : 'gone'
  }

  async updateWaiting(
    id: string,
    waitingId: string,
    change: { status: WaitStatus; entryId: string | null },
    onlyFrom: WaitStatus[],
  ): Promise<boolean> {
    const rows = await this.query(
      `WITH changed AS (
         UPDATE mawid_waiting SET status = $3, entry_id = $4
         WHERE sandbox_id = $1 AND id = $2 AND status = ANY(string_to_array($5, ',')) RETURNING sandbox_id
       ), bumped AS (
         UPDATE mawid_sandbox SET version = version + 1 WHERE id IN (SELECT sandbox_id FROM changed)
       )
       SELECT * FROM changed`,
      [id, waitingId, change.status, change.entryId, onlyFrom.join(',')],
    )
    return rows.length > 0
  }

  async findWaitingByToken(token: string, now: Instant) {
    const [row] = await this.query<WaitingRow & { sandbox_id: string }>(
      `SELECT w.* FROM mawid_waiting w JOIN mawid_sandbox s ON s.id = w.sandbox_id
       WHERE w.token = $1 AND s.expires_at > $2`,
      [token, iso(now)],
    )
    return row ? { sandboxId: row.sandbox_id, waiting: toStoredWaiting(row) } : null
  }

  async hit(key: string, limit: number, windowMs: number, now: Instant): Promise<boolean> {
    const [row] = await this.query<{ hits: number }>(
      `INSERT INTO mawid_rate AS r (key, since, hits) VALUES ($1, $2, 1)
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN r.since <= $3 THEN 1 ELSE r.hits + 1 END,
         since = CASE WHEN r.since <= $3 THEN $2 ELSE r.since END
       RETURNING hits`,
      [key, iso(now), iso(now - windowMs)],
    )
    return (row?.hits ?? limit + 1) <= limit
  }

  async readContent(): Promise<ContentRow | null> {
    const [row] = await this.query<ContentRecord>('SELECT * FROM mawid_content WHERE id = $1', [CONTENT_ID])
    return row ? toContent(row) : null
  }

  async saveContent(doc: unknown, expected: number, now: Instant): Promise<ContentRow | null> {
    const [row] = await this.query<ContentRecord>(
      expected === 0
        ? `INSERT INTO mawid_content (id, doc, version, updated_at) VALUES ($1, $2::jsonb, $3::integer + 1, $4)
           ON CONFLICT (id) DO NOTHING RETURNING *`
        : `UPDATE mawid_content SET doc = $2::jsonb, version = version + 1, updated_at = $4
           WHERE id = $1 AND version = $3::integer RETURNING *`,
      [CONTENT_ID, JSON.stringify(doc), expected, iso(now)],
    )
    return row ? toContent(row) : null
  }

  async countDemos(now: Instant): Promise<DemoCount> {
    // Seeded entries have no private link.
    const [row] = await this.query<DemoCount>(
      `SELECT count(*)::integer AS demos, coalesce(sum(
         (SELECT count(*) FROM mawid_entry e WHERE e.sandbox_id = s.id AND e.kind = 'booking' AND e.token <> '')
       ), 0)::integer AS bookings
       FROM mawid_sandbox s WHERE s.expires_at > $1`,
      [iso(now)],
    )
    return row ?? { demos: 0, bookings: 0 }
  }

  private async query<Row>(text: string, params: unknown[]): Promise<Row[]> {
    this.ready ??= this.sql.exec(SCHEMA).catch((error: unknown) => {
      this.ready = null
      throw error
    })
    await this.ready
    return this.sql.query<Row>(text, params)
  }
}
