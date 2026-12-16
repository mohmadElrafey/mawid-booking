import { BUSINESSES } from '@/domain/catalog'
import { seedEntries } from '@/domain/seed'
import { MINUTE } from '@/domain/types'
import { AppError } from './errors'
import { releaseExpiredOffers } from './offers'
import type { Store } from './store/types'
import { toView, type SandboxView, type ViewKind } from './views'

export type Deps = { store: Store; now: () => number; newId: () => string }

export const SANDBOX_LIFETIME = 24 * 60 * MINUTE
const CREATE_LIMIT = 30
const HOUR = 60 * MINUTE

/** Returns the visitor's sandbox and creates it, with its seeded week, on the first visit. */
export async function ensureSandbox(deps: Deps, id: string, address: string): Promise<SandboxView> {
  const existing = await readSandbox(deps, id, 'owner')
  if (existing) return existing
  const now = deps.now()
  if (!(await deps.store.hit(`create:${address}`, CREATE_LIMIT, HOUR, now))) throw new AppError('rate_limited')
  await deps.store.createSandbox(
    {
      id,
      createdAt: now,
      expiresAt: now + SANDBOX_LIFETIME,
      settings: { barber: BUSINESSES.barber.defaults, pitch: BUSINESSES.pitch.defaults },
    },
    seedEntries(id, now),
    now,
  )
  const created = await readSandbox(deps, id, 'owner')
  if (!created) throw new AppError('server')
  return created
}

export async function readSandbox(deps: Deps, id: string, kind: ViewKind): Promise<SandboxView | null> {
  const now = deps.now()
  const peek = await deps.store.peek(id, now)
  if (!peek) return null
  if (peek.offerDue) await releaseExpiredOffers(deps, id)
  const snapshot = await deps.store.read(id, now)
  return snapshot && toView(snapshot, kind, now)
}

/** Answers a poll: null when nothing changed since `knownVersion`. */
export async function pollSandbox(
  deps: Deps,
  id: string,
  kind: ViewKind,
  knownVersion: number | null,
): Promise<SandboxView | null> {
  const peek = await deps.store.peek(id, deps.now())
  if (!peek) throw new AppError('expired')
  if (!peek.offerDue && peek.version === knownVersion) return null
  const view = await readSandbox(deps, id, kind)
  if (!view) throw new AppError('expired')
  return view
}
