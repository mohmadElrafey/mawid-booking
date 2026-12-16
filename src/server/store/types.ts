import type { BusinessId, Entry, EntryStatus, Instant, Settings, Waiting, WaitStatus } from '@/domain/types'

/** `saved` marks hours the visitor chose. Without it a sandbox follows the published hours. */
export type StoredSettings = Settings & { saved?: true }
export type AllSettings = Record<BusinessId, StoredSettings>

/** The published content as it was stored. `doc` is checked by whoever reads it. */
export type ContentRow = { version: number; doc: unknown; savedAt: Instant }

export type DemoCount = { demos: number; bookings: number }

export type Snapshot = {
  id: string
  version: number
  createdAt: Instant
  expiresAt: Instant
  settings: AllSettings
  /** Everything except cancelled entries. */
  entries: Entry[]
  waiting: Waiting[]
  /** Null until something is published. Read together with the rest, so that both belong to one moment. */
  content: ContentRow | null
}

/** The private parts of an entry, never sent to anyone but its owner. */
export type StoredEntry = Entry & { token: string; clientKey: string }
export type StoredWaiting = Waiting & { token: string; clientKey: string }

export function withoutSecrets<T extends { token: string; clientKey: string }>({ token, clientKey, ...rest }: T) {
  return rest
}

export type NewSandbox = Pick<Snapshot, 'id' | 'createdAt' | 'expiresAt' | 'settings'>

export type InsertResult =
  | { kind: 'created' | 'replayed'; entry: StoredEntry }
  | { kind: 'conflict' }
  | { kind: 'full' }
  | { kind: 'gone' }

export type EntryChange = Partial<Pick<Entry, 'resourceId' | 'start' | 'end' | 'status' | 'price'>>

export type UpdateResult = { kind: 'updated'; entry: StoredEntry } | { kind: 'conflict' } | { kind: 'missing' }

export type Guard = 'database' | 'memory'

export type Limits = { sandboxes: number; entries: number; waiting: number }

export const LIMITS: Limits = { sandboxes: 400, entries: 600, waiting: 40 }

/**
 * Both drivers guarantee that two active entries of one resource never overlap,
 * however many calls run at once. `tests/store.contract.test.ts` holds them to it.
 */
export interface Store {
  /** What refuses an overlap here. Shown with the result of the double-booking test. */
  readonly guard: Guard
  /** Returns false when the sandbox already exists. Drops expired sandboxes, then the oldest, to stay in the limit. */
  createSandbox(sandbox: NewSandbox, entries: Entry[], now: Instant): Promise<boolean>
  /** The cheap read behind every poll. */
  peek(id: string, now: Instant): Promise<{ version: number; contentVersion: number; offerDue: boolean } | null>
  read(id: string, now: Instant): Promise<Snapshot | null>
  saveSettings(id: string, business: BusinessId, settings: StoredSettings): Promise<boolean>

  insertEntry(id: string, entry: StoredEntry, now: Instant): Promise<InsertResult>
  updateEntry(id: string, entryId: string, change: EntryChange, onlyFrom: EntryStatus[]): Promise<UpdateResult>
  findEntryByToken(token: string, now: Instant): Promise<{ sandboxId: string; entry: StoredEntry } | null>

  insertWaiting(id: string, waiting: StoredWaiting, now: Instant): Promise<StoredWaiting | 'full' | 'gone'>
  updateWaiting(
    id: string,
    waitingId: string,
    change: { status: WaitStatus; entryId: string | null },
    onlyFrom: WaitStatus[],
  ): Promise<boolean>
  findWaitingByToken(token: string, now: Instant): Promise<{ sandboxId: string; waiting: StoredWaiting } | null>

  /** Counts one use of `key` and says whether it is still within the limit for the window. */
  hit(key: string, limit: number, windowMs: number, now: Instant): Promise<boolean>

  readContent(): Promise<ContentRow | null>
  /** Replaces version `expected`, where 0 means that nothing is stored yet. Null when another save came first. */
  saveContent(doc: unknown, expected: number, now: Instant): Promise<ContentRow | null>
  /** Demos that are open now, and the bookings people made in them. */
  countDemos(now: Instant): Promise<DemoCount>
}
