import { BUSINESSES } from '@/domain/catalog'
import { seedEntries } from '@/domain/seed'
import { MINUTE } from '@/domain/types'
import { SANDBOX_LIFETIME } from '@/lib/limits'
import { readCatalog } from './content'
import { AppError } from './errors'
import { expiredOffers, releaseExpiredOffers } from './offers'
import type { Store } from './store/types'
import { toView, type SandboxView, type ViewKind } from './views'

export type Deps = { store: Store; now: () => number; newId: () => string }

const CREATE_LIMIT = 30
const HOUR = 60 * MINUTE

/** Unmarked, so the sandbox follows the published hours until its visitor saves others. */
const ORIGINAL_SETTINGS = { barber: BUSINESSES.barber.defaults, pitch: BUSINESSES.pitch.defaults }

/** Returns the visitor's sandbox and creates it, with its seeded week, on the first visit. */
export async function ensureSandbox(deps: Deps, id: string, address: string): Promise<SandboxView> {
  const existing = await readSandbox(deps, id, 'owner')
  if (existing) return existing
  const now = deps.now()
  if (!(await deps.store.hit(`create:${address}`, CREATE_LIMIT, HOUR, now))) throw new AppError('rate_limited')
  const catalog = await readCatalog(deps)
  await deps.store.createSandbox(
    {
      id,
      createdAt: now,
      expiresAt: now + SANDBOX_LIFETIME,
      settings: ORIGINAL_SETTINGS,
    },
    seedEntries(id, now, catalog),
    now,
  )
  const created = await readSandbox(deps, id, 'owner')
  if (!created) throw new AppError('server')
  return created
}

export async function readSandbox(deps: Deps, id: string, kind: ViewKind): Promise<SandboxView | null> {
  const now = deps.now()
  const snapshot = await deps.store.read(id, now)
  if (!snapshot || expiredOffers(snapshot, now).length === 0) return snapshot && toView(snapshot, kind, now)
  await releaseExpiredOffers(deps, snapshot)
  const settled = await deps.store.read(id, now)
  return settled && toView(settled, kind, now)
}

/** Answers a poll: null when neither the sandbox nor the published content changed since the known versions. */
export async function pollSandbox(
  deps: Deps,
  id: string,
  kind: ViewKind,
  knownVersion: number | null,
  knownContent = 0,
): Promise<SandboxView | null> {
  const peek = await deps.store.peek(id, deps.now())
  if (!peek) throw new AppError('expired')
  if (!peek.offerDue && peek.version === knownVersion && peek.contentVersion === knownContent) return null
  const view = await readSandbox(deps, id, kind)
  if (!view) throw new AppError('expired')
  return view
}

/** The page when storage cannot be reached: the original data, which the browser replaces once there is an answer. */
export function previewSandbox(id: string, now: number): SandboxView {
  return toView(
    {
      id,
      version: 0,
      createdAt: now,
      expiresAt: now + SANDBOX_LIFETIME,
      settings: ORIGINAL_SETTINGS,
      entries: seedEntries(id, now),
      waiting: [],
      content: null,
    },
    'owner',
    now,
  )
}
