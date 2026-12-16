import { busyFrom, dateOfStart } from '@/domain/availability'
import { holdEnd, MINUTE, type Entry, type Instant } from '@/domain/types'
import { nextOffer, OFFER_MINUTES } from '@/domain/waitlist'
import { catalogOf, settingsOf } from './content'
import type { Deps } from './sandbox'
import type { Snapshot } from './store/types'

/** Holds freed time for the first person on the waiting list whose service fits into it. */
export async function offerFreedTime(deps: Deps, sandboxId: string, freed: Entry): Promise<void> {
  const { store, newId } = deps
  const now = deps.now()
  const snapshot = await store.read(sandboxId, now)
  if (!snapshot) return
  const business = catalogOf(snapshot.content)[freed.business]
  const context = { business, settings: settingsOf(snapshot.settings[business.id], business), now }
  const date = dateOfStart(business, context.settings, freed.start)
  if (!date) return

  const offer = nextOffer(
    context,
    { resourceId: freed.resourceId, date, start: freed.start, end: holdEnd(freed) },
    snapshot.waiting,
    busyFrom(snapshot.entries, business.id),
  )
  if (!offer) return
  const id = newId()
  const held = await store.insertEntry(
    sandboxId,
    {
      id,
      business: business.id,
      resourceId: offer.resourceId,
      kind: 'booking',
      status: 'offered',
      source: 'online',
      ...offer.slot,
      bufferMin: context.settings.bufferMin,
      serviceId: offer.waiting.serviceId,
      customer: offer.waiting.customer,
      price: offer.price,
      createdAt: now,
      offerExpiresAt: now + OFFER_MINUTES * MINUTE,
      token: newId(),
      clientKey: `offer:${id}`,
    },
    now,
  )
  // Someone booked the freed time first. That is allowed; the person keeps their place in line.
  if (held.kind !== 'created') return
  const isTheirs = await store.updateWaiting(sandboxId, offer.waiting.id, { status: 'offered', entryId: id }, ['waiting'])
  if (!isTheirs) await store.updateEntry(sandboxId, id, { status: 'cancelled' }, ['offered'])
}

/** Offers nobody answered in time. */
export const expiredOffers = ({ entries }: Pick<Snapshot, 'entries'>, now: Instant): Entry[] =>
  entries.filter((entry) => entry.status === 'offered' && entry.offerExpiresAt !== null && entry.offerExpiresAt <= now)

/** Takes back offers nobody answered and passes the time to the next person. */
export async function releaseExpiredOffers(deps: Deps, snapshot: Snapshot): Promise<void> {
  const sandboxId = snapshot.id
  for (const entry of expiredOffers(snapshot, deps.now())) {
    const released = await deps.store.updateEntry(sandboxId, entry.id, { status: 'cancelled' }, ['offered'])
    if (released.kind !== 'updated') continue
    const waiting = snapshot.waiting.find((item) => item.entryId === entry.id)
    if (waiting) await deps.store.updateWaiting(sandboxId, waiting.id, { status: 'left', entryId: null }, ['offered'])
    await offerFreedTime(deps, sandboxId, entry)
  }
}
