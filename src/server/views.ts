import type { Entry, Instant, Waiting } from '@/domain/types'
import type { AllSettings, Snapshot } from './store/types'

export type ViewKind = 'public' | 'owner'

/** What a browser receives about a sandbox. */
export type SandboxView = {
  id: string
  version: number
  /** Server clock, so that a wrong clock on the device does not move the current time line. */
  now: Instant
  expiresAt: Instant
  settings: AllSettings
  entries: Entry[]
  waiting: Waiting[]
}

const NOBODY = { en: '', ar: '' }

/** Customers see which time is taken, never by whom or for how much. */
const hideEntry = (entry: Entry): Entry => ({ ...entry, customer: NOBODY, price: 0, source: 'online', serviceId: null })

export function toView(snapshot: Snapshot, kind: ViewKind, now: Instant): SandboxView {
  const { id, version, expiresAt, settings, entries, waiting } = snapshot
  const base = { id, version, now, expiresAt, settings }
  if (kind === 'owner') return { ...base, entries, waiting }
  return {
    ...base,
    entries: entries.filter((entry) => entry.status !== 'no_show').map(hideEntry),
    waiting: waiting.map((item) => ({ ...item, customer: NOBODY })),
  }
}
