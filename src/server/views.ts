import type { BusinessId, Catalog, Entry, Instant, Settings, Waiting } from '@/domain/types'
import { catalogOf, settingsOf } from './content'
import type { Snapshot } from './store/types'

export type ViewKind = 'public' | 'owner'

/** What a browser receives about a sandbox. */
export type SandboxView = {
  id: string
  version: number
  /** Rises when the dashboard publishes something. */
  contentVersion: number
  /** Server clock, so that a wrong clock on the device does not move the current time line. */
  now: Instant
  expiresAt: Instant
  businesses: Catalog
  /** The hours in force: the visitor's own, or else the published ones. */
  settings: Record<BusinessId, Settings>
  entries: Entry[]
  waiting: Waiting[]
}

const NOBODY = { en: '', ar: '' }

/** Customers see which time is taken, never by whom or for how much. */
const hideEntry = (entry: Entry): Entry => ({ ...entry, customer: NOBODY, price: 0, source: 'online', serviceId: null })

export function toView(snapshot: Snapshot, kind: ViewKind, now: Instant): SandboxView {
  const { id, version, expiresAt, content, entries, waiting } = snapshot
  const businesses = catalogOf(content)
  const settings = {
    barber: settingsOf(snapshot.settings.barber, businesses.barber),
    pitch: settingsOf(snapshot.settings.pitch, businesses.pitch),
  }
  const base = { id, version, contentVersion: content?.version ?? 0, now, expiresAt, businesses, settings }
  if (kind === 'owner') return { ...base, entries, waiting }
  return {
    ...base,
    entries: entries.filter((entry) => entry.status !== 'no_show').map(hideEntry),
    waiting: waiting.map((item) => ({ ...item, customer: NOBODY })),
  }
}
