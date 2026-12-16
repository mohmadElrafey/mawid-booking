import { dateOfStart } from '@/domain/availability'
import { bookedResource, findResource, findService, offers } from '@/domain/catalog'
import { bookableDates } from '@/domain/hours'
import { overlaps } from '@/domain/intervals'
import { priceFor } from '@/domain/pricing'
import { addDays, localDate } from '@/domain/time'
import { holdEnd, isActive, MINUTE, type Entry, type Interval } from '@/domain/types'
import { contextOf, created, limit, loadSnapshot, type Context } from './bookings'
import { AppError, type Clash } from './errors'
import { offerFreedTime } from './offers'
import type { Deps } from './sandbox'
import type { OwnerChangeInput, OwnerEntryInput, SettingsInput } from './schemas'
import { withoutSecrets } from './store/types'

const CHANGES_PER_MINUTE = 60
/** People do turn up early, so an arrival can be marked a little before the start. */
export const EARLY_ARRIVAL = 60 * MINUTE

/** The owner may work outside the usual hours, but only within the days the calendar shows. */
function assertInCalendar({ business, settings, now }: Context, start: number) {
  const dates = bookableDates(business, settings, now)
  const date = localDate(start, business.timeZone)
  if (date < dates[0]! || date > addDays(dates.at(-1)!, 1)) throw new AppError('unavailable', { reason: 'horizon' })
}

async function findClash(deps: Deps, sandboxId: string, wanted: Pick<Entry, 'id' | 'business' | 'resourceId'> & Interval) {
  const { entries } = await loadSnapshot(deps, sandboxId)
  const other = entries.find(
    (entry) =>
      entry.id !== wanted.id &&
      entry.business === wanted.business &&
      entry.resourceId === wanted.resourceId &&
      isActive(entry) &&
      overlaps({ start: entry.start, end: holdEnd(entry) }, wanted),
  )
  return other && ({ kind: other.kind, customer: other.customer, start: other.start, end: other.end } satisfies Clash)
}

export async function addEntry(deps: Deps, sandboxId: string, input: OwnerEntryInput): Promise<Entry> {
  await limit(deps, `owner:${sandboxId}`, CHANGES_PER_MINUTE)
  const now = deps.now()
  const context = contextOf(await loadSnapshot(deps, sandboxId), input.business, now)
  const { business, settings } = context
  const resource = findResource(business, input.resourceId)
  const service = input.kind === 'booking' ? findService(business, input.serviceId) : undefined
  if (!resource || (input.kind === 'booking' && (!service || !offers(resource, service.id)))) {
    throw new AppError('unavailable', { reason: 'not_offered' })
  }
  assertInCalendar(context, input.start)

  const minutes = input.kind === 'block' ? input.durationMin : service!.durationMin
  const slot = { start: input.start, end: input.start + minutes * MINUTE }
  const bufferMin = input.kind === 'block' ? 0 : settings.bufferMin
  const date = dateOfStart(business, settings, slot.start) ?? localDate(slot.start, business.timeZone)
  const label = input.kind === 'block' ? input.note : input.name
  const id = deps.newId()
  const result = created(
    await deps.store.insertEntry(
      sandboxId,
      {
        id,
        business: business.id,
        resourceId: resource.id,
        kind: input.kind,
        status: 'booked',
        source: slot.start <= now + 60 * MINUTE ? 'walk_in' : 'owner',
        ...slot,
        bufferMin,
        serviceId: service?.id ?? null,
        customer: { en: label, ar: label },
        price: input.kind === 'block' ? 0 : priceFor(business, service, resource, date, slot),
        createdAt: now,
        offerExpiresAt: null,
        token: deps.newId(),
        clientKey: input.clientKey,
      },
      now,
    ),
  )
  if (result === 'conflict') {
    const wanted = { id, business: business.id, resourceId: resource.id, start: slot.start, end: slot.end + bufferMin * MINUTE }
    throw new AppError('taken', { clash: await findClash(deps, sandboxId, wanted) })
  }
  return withoutSecrets(result)
}

export async function changeEntry(
  deps: Deps,
  sandboxId: string,
  entryId: string,
  input: OwnerChangeInput,
): Promise<Entry> {
  await limit(deps, `owner:${sandboxId}`, CHANGES_PER_MINUTE)
  const now = deps.now()
  const snapshot = await loadSnapshot(deps, sandboxId)
  const entry = snapshot.entries.find(({ id }) => id === entryId)
  if (!entry) throw new AppError('not_found')
  const context = contextOf(snapshot, entry.business, now)

  if (input.action === 'cancel') {
    const result = await deps.store.updateEntry(sandboxId, entryId, { status: 'cancelled' }, [
      'booked',
      'arrived',
      'no_show',
      'offered',
    ])
    if (result.kind !== 'updated') throw new AppError('not_found')
    const waiting = snapshot.waiting.find((item) => item.entryId === entryId && item.status === 'offered')
    if (waiting) await deps.store.updateWaiting(sandboxId, waiting.id, { status: 'waiting', entryId: null }, ['offered'])
    // A withdrawn offer is the owner's decision; handing the same time straight back would undo it.
    else if (isActive(entry)) await offerFreedTime(deps, sandboxId, entry)
    return withoutSecrets(result.entry)
  }

  if (input.action === 'status') {
    if (entry.kind === 'block') throw new AppError('not_changeable')
    if (input.status === 'arrived' && entry.start - EARLY_ARRIVAL > now) throw new AppError('too_early')
    if (input.status === 'no_show' && entry.start > now) throw new AppError('too_early')
    const result = await deps.store.updateEntry(sandboxId, entryId, { status: input.status }, ['booked', 'arrived', 'no_show'])
    if (result.kind === 'missing') throw new AppError('not_changeable')
    if (result.kind === 'conflict') {
      throw new AppError('taken', { clash: await findClash(deps, sandboxId, { ...entry, end: holdEnd(entry) }) })
    }
    return withoutSecrets(result.entry)
  }

  // A booking may stay with someone who takes no new ones, but not move to them.
  const { resourceId } = input
  if (resourceId !== entry.resourceId && !findResource(context.business, resourceId)) {
    throw new AppError('unavailable', { reason: 'not_offered' })
  }
  assertInCalendar(context, input.start)
  const slot = { start: input.start, end: input.start + input.durationMin * MINUTE }
  const result = await deps.store.updateEntry(
    sandboxId,
    entryId,
    { resourceId, ...slot, price: movedPrice(context, entry, resourceId, slot) },
    ['booked', 'arrived'],
  )
  if (result.kind === 'missing') throw new AppError('not_changeable')
  if (result.kind === 'conflict') {
    const wanted = { ...entry, ...slot, resourceId, end: slot.end + entry.bufferMin * MINUTE }
    throw new AppError('taken', { clash: await findClash(deps, sandboxId, wanted) })
  }
  if (entry.start !== slot.start || entry.resourceId !== resourceId) await offerFreedTime(deps, sandboxId, entry)
  return withoutSecrets(result.entry)
}

/** Hourly resources are charged for the new time; a fixed price stays what the customer was told. */
function movedPrice({ business, settings }: Context, entry: Entry, resourceId: string, slot: Interval): number {
  const isMoved = slot.start !== entry.start || slot.end !== entry.end || resourceId !== entry.resourceId
  const resource = bookedResource(business, resourceId)
  if (!isMoved || !resource.rate || entry.kind === 'block') return entry.price
  const date = dateOfStart(business, settings, slot.start) ?? localDate(slot.start, business.timeZone)
  return priceFor(business, undefined, resource, date, slot)
}

export async function saveSettings(deps: Deps, sandboxId: string, { business, settings }: SettingsInput): Promise<void> {
  await limit(deps, `owner:${sandboxId}`, CHANGES_PER_MINUTE)
  if (!(await deps.store.saveSettings(sandboxId, business, { ...settings, saved: true }))) throw new AppError('expired')
}
