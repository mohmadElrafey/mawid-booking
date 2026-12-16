import { overlaps } from '@/domain/intervals'
import {
  holdEnd,
  isActive,
  type BusinessId,
  type Entry,
  type EntryStatus,
  type Instant,
  type WaitStatus,
} from '@/domain/types'
import { KeyedMutex } from './mutex'
import {
  LIMITS,
  withoutSecrets,
  type ContentRow,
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

type Sandbox = NewSandbox & {
  version: number
  entries: Map<string, StoredEntry>
  waiting: Map<string, StoredWaiting>
}

const laneOf = (sandboxId: string, entry: Pick<Entry, 'business' | 'resourceId'>) =>
  `${sandboxId}/${entry.business}/${entry.resourceId}`

/** Seeded entries have no private link. */
const isMadeByVisitor = ({ kind, token }: StoredEntry) => kind === 'booking' && token !== ''

/** For development and tests. Holds one process worth of data, so it cannot serve several instances. */
export class MemoryStore implements Store {
  readonly guard = 'memory'
  private readonly sandboxes = new Map<string, Sandbox>()
  private readonly rates = new Map<string, { since: Instant; hits: number }>()
  private readonly lanes = new KeyedMutex()
  private content: ContentRow | null = null

  constructor(private readonly limits: Limits = LIMITS) {}

  async createSandbox(sandbox: NewSandbox, entries: Entry[], now: Instant): Promise<boolean> {
    for (const [id, item] of this.sandboxes) if (item.expiresAt <= now) this.sandboxes.delete(id)
    if (this.sandboxes.has(sandbox.id)) return false
    const oldest = [...this.sandboxes.values()].sort((a, b) => a.expiresAt - b.expiresAt)
    for (const item of oldest.slice(0, Math.max(0, oldest.length - this.limits.sandboxes + 1))) {
      this.sandboxes.delete(item.id)
    }
    const stored = entries.map((entry): StoredEntry => ({ ...entry, token: '', clientKey: `seed:${entry.id}` }))
    this.sandboxes.set(sandbox.id, {
      ...structuredClone(sandbox),
      version: 1,
      entries: new Map(stored.map((entry) => [entry.id, entry])),
      waiting: new Map(),
    })
    return true
  }

  async peek(id: string, now: Instant) {
    const sandbox = this.live(id, now)
    if (!sandbox) return null
    const offerDue = [...sandbox.entries.values()].some(
      (entry) => entry.status === 'offered' && entry.offerExpiresAt !== null && entry.offerExpiresAt <= now,
    )
    return { version: sandbox.version, contentVersion: this.content?.version ?? 0, offerDue }
  }

  async read(id: string, now: Instant): Promise<Snapshot | null> {
    const sandbox = this.live(id, now)
    if (!sandbox) return null
    const { entries, waiting, ...rest } = sandbox
    return structuredClone({
      ...rest,
      entries: [...entries.values()].filter((entry) => entry.status !== 'cancelled').map(withoutSecrets),
      waiting: [...waiting.values()].map(withoutSecrets),
      content: this.content,
    })
  }

  async saveSettings(id: string, business: BusinessId, settings: StoredSettings): Promise<boolean> {
    const sandbox = this.sandboxes.get(id)
    if (!sandbox) return false
    sandbox.settings = { ...sandbox.settings, [business]: structuredClone(settings) }
    sandbox.version += 1
    return true
  }

  insertEntry(id: string, entry: StoredEntry, now: Instant): Promise<InsertResult> {
    return this.lanes.run([laneOf(id, entry)], async () => {
      const sandbox = this.live(id, now)
      if (!sandbox) return { kind: 'gone' }
      const same = [...sandbox.entries.values()].find((item) => item.clientKey === entry.clientKey)
      if (same) return { kind: 'replayed', entry: { ...same } }
      if (sandbox.entries.size >= this.limits.entries) return { kind: 'full' }
      if (this.clashes(sandbox, entry)) return { kind: 'conflict' }
      sandbox.entries.set(entry.id, { ...entry })
      sandbox.version += 1
      return { kind: 'created', entry: { ...entry } }
    })
  }

  async updateEntry(
    id: string,
    entryId: string,
    change: EntryChange,
    onlyFrom: EntryStatus[],
  ): Promise<UpdateResult> {
    const current = this.sandboxes.get(id)?.entries.get(entryId)
    if (!current) return { kind: 'missing' }
    const lanes = [laneOf(id, current), laneOf(id, { ...current, ...change })]
    return this.lanes.run(lanes, async () => {
      const sandbox = this.sandboxes.get(id)
      const latest = sandbox?.entries.get(entryId)
      if (!sandbox || !latest || !onlyFrom.includes(latest.status)) return { kind: 'missing' }
      const next = { ...latest, ...change }
      if (next.status !== 'offered') next.offerExpiresAt = null
      if (this.clashes(sandbox, next)) return { kind: 'conflict' }
      sandbox.entries.set(entryId, next)
      sandbox.version += 1
      return { kind: 'updated', entry: { ...next } }
    })
  }

  async findEntryByToken(token: string, now: Instant) {
    for (const sandbox of this.sandboxes.values()) {
      if (!token || sandbox.expiresAt <= now) continue
      const entry = [...sandbox.entries.values()].find((item) => item.token === token)
      if (entry) return { sandboxId: sandbox.id, entry: { ...entry } }
    }
    return null
  }

  async insertWaiting(id: string, waiting: StoredWaiting, now: Instant): Promise<StoredWaiting | 'full' | 'gone'> {
    const sandbox = this.live(id, now)
    if (!sandbox) return 'gone'
    const same = [...sandbox.waiting.values()].find((item) => item.clientKey === waiting.clientKey)
    if (same) return { ...same }
    if (sandbox.waiting.size >= this.limits.waiting) return 'full'
    sandbox.waiting.set(waiting.id, { ...waiting })
    sandbox.version += 1
    return { ...waiting }
  }

  async updateWaiting(
    id: string,
    waitingId: string,
    change: { status: WaitStatus; entryId: string | null },
    onlyFrom: WaitStatus[],
  ): Promise<boolean> {
    const sandbox = this.sandboxes.get(id)
    const waiting = sandbox?.waiting.get(waitingId)
    if (!sandbox || !waiting || !onlyFrom.includes(waiting.status)) return false
    sandbox.waiting.set(waitingId, { ...waiting, ...change })
    sandbox.version += 1
    return true
  }

  async findWaitingByToken(token: string, now: Instant) {
    for (const sandbox of this.sandboxes.values()) {
      if (!token || sandbox.expiresAt <= now) continue
      const waiting = [...sandbox.waiting.values()].find((item) => item.token === token)
      if (waiting) return { sandboxId: sandbox.id, waiting: { ...waiting } }
    }
    return null
  }

  async hit(key: string, limit: number, windowMs: number, now: Instant): Promise<boolean> {
    if (this.rates.size > 5000) this.rates.clear()
    const rate = this.rates.get(key)
    const next = !rate || rate.since <= now - windowMs ? { since: now, hits: 1 } : { ...rate, hits: rate.hits + 1 }
    this.rates.set(key, next)
    return next.hits <= limit
  }

  async readContent(): Promise<ContentRow | null> {
    return structuredClone(this.content)
  }

  async saveContent(doc: unknown, expected: number, now: Instant): Promise<ContentRow | null> {
    if ((this.content?.version ?? 0) !== expected) return null
    this.content = structuredClone({ version: expected + 1, doc, savedAt: now })
    return this.readContent()
  }

  async countDemos(now: Instant) {
    const open = [...this.sandboxes.values()].filter(({ expiresAt }) => expiresAt > now)
    const made = open.flatMap(({ entries }) => [...entries.values()].filter(isMadeByVisitor))
    return { demos: open.length, bookings: made.length }
  }

  private live(id: string, now: Instant): Sandbox | undefined {
    const sandbox = this.sandboxes.get(id)
    return sandbox && sandbox.expiresAt > now ? sandbox : undefined
  }

  private clashes(sandbox: Sandbox, entry: Entry): boolean {
    if (!isActive(entry)) return false
    const hold = { start: entry.start, end: holdEnd(entry) }
    return [...sandbox.entries.values()].some(
      (other) =>
        other.id !== entry.id &&
        other.business === entry.business &&
        other.resourceId === entry.resourceId &&
        isActive(other) &&
        overlaps({ start: other.start, end: holdEnd(other) }, hold),
    )
  }
}
