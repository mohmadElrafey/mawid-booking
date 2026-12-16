import {
  busyFrom,
  candidates,
  checkRules,
  dateOfStart,
  dayStarts,
  nearestAlternatives,
  type Selection,
} from '@/domain/availability'
import { asAgreed } from '@/domain/catalog'
import { bookableDates } from '@/domain/hours'
import { ANY, MINUTE, type Business, type BusinessId, type Entry, type Instant, type LocalDate, type Settings } from '@/domain/types'
import { catalogOf, readCatalog, settingsOf } from './content'
import { AppError } from './errors'
import { offerFreedTime } from './offers'
import type { Deps } from './sandbox'
import type { BookingInput, ManageInput, OfferInput, WaitingInput } from './schemas'
import { withoutSecrets, type Guard, type InsertResult, type Snapshot, type StoredEntry, type StoredWaiting } from './store/types'

export const RACE_SIZE = 20
const RACES_PER_MINUTE = 6

export type Context = { business: Business; settings: Settings; now: Instant }

export type Receipt = { entry: Entry; token: string; changeUntil: Instant }
export type WaitingReceipt = { id: string; token: string }

export async function loadSnapshot(deps: Deps, sandboxId: string): Promise<Snapshot> {
  const snapshot = await deps.store.read(sandboxId, deps.now())
  if (!snapshot) throw new AppError('expired')
  return snapshot
}

export function contextOf(snapshot: Snapshot, businessId: BusinessId, now: Instant): Context {
  const business = catalogOf(snapshot.content)[businessId]
  return { business, settings: settingsOf(snapshot.settings[businessId], business), now }
}

async function limit(deps: Deps, key: string, count: number): Promise<void> {
  if (!(await deps.store.hit(key, count, MINUTE, deps.now()))) throw new AppError('rate_limited')
}

/**
 * Where a change to a demo starts. The demo is looked up before anything is counted: a counter
 * for every made-up id would let anyone fill the database.
 */
export async function openForChange(deps: Deps, sandboxId: string, bucket: string, count: number): Promise<Snapshot> {
  const snapshot = await loadSnapshot(deps, sandboxId)
  await limit(deps, `${bucket}:${sandboxId}`, count)
  return snapshot
}

/** Turns a store answer into the entry, or into the refusal that explains it. */
export function created(result: InsertResult): StoredEntry | 'conflict' {
  if (result.kind === 'gone') throw new AppError('expired')
  if (result.kind === 'full') throw new AppError('full')
  return result.kind === 'conflict' ? 'conflict' : result.entry
}

const changeUntil = (entry: Entry, { rules }: Business) => entry.start - rules.changeNoticeMin * MINUTE

function toReceipt(stored: StoredEntry, business: Business): Receipt {
  const entry = withoutSecrets(stored)
  return { entry, token: stored.token, changeUntil: changeUntil(entry, business) }
}

async function refuseTaken(
  deps: Deps,
  sandboxId: string,
  businessId: BusinessId,
  selection: Selection,
  start: Instant,
): Promise<never> {
  const snapshot = await loadSnapshot(deps, sandboxId)
  const context = contextOf(snapshot, businessId, deps.now())
  const date = dateOfStart(context.business, context.settings, start)
  const busy = busyFrom(snapshot.entries, businessId)
  throw new AppError('taken', {
    alternatives: date ? nearestAlternatives(context, selection, date, start, busy) : [],
  })
}

/** Least busy first. Only an order of attempts: the store still decides each one. */
function attemptOrder(context: Context, selection: Selection, date: LocalDate | null, start: Instant, entries: Entry[]) {
  const all = candidates(context.business, selection).map(({ id }) => id)
  if (selection.resourceId !== ANY || !date) return all
  const free = dayStarts(context, selection, date, busyFrom(entries, context.business.id)).find(
    (option) => option.start === start,
  )?.free
  return free ?? all
}

export async function bookOnline(deps: Deps, sandboxId: string, input: BookingInput): Promise<Receipt> {
  const count = input.race ? RACE_SIZE * RACES_PER_MINUTE : 30
  const snapshot = await openForChange(deps, sandboxId, input.race ? 'race' : 'book', count)
  const now = deps.now()
  const context = contextOf(snapshot, input.business, now)
  const { business, settings } = context
  const selection = { serviceId: input.serviceId, resourceId: input.resourceId }
  if (selection.resourceId === ANY && !business.allowAny) throw new AppError('invalid')

  const date = dateOfStart(business, settings, input.start)
  const order = attemptOrder(context, selection, date, input.start, snapshot.entries)
  const checked = order.map((resourceId) => checkRules(context, { ...selection, resourceId }, input.start))
  const allowed = checked.filter((check) => 'slot' in check)
  if (allowed.length === 0) {
    const refused = checked.find((check) => 'reason' in check)
    if (refused) throw new AppError('unavailable', { reason: refused.reason })
    if (candidates(business, selection).length === 0) throw new AppError('unavailable', { reason: 'not_offered' })
  }

  for (const { resource, slot, price } of allowed) {
    const result = created(
      await deps.store.insertEntry(
        sandboxId,
        {
          id: deps.newId(),
          business: business.id,
          resourceId: resource.id,
          kind: 'booking',
          status: 'booked',
          source: 'online',
          ...slot,
          bufferMin: settings.bufferMin,
          serviceId: input.serviceId,
          customer: { en: input.name, ar: input.name },
          price,
          createdAt: now,
          offerExpiresAt: null,
          token: deps.newId(),
          clientKey: input.clientKey,
        },
        now,
      ),
    )
    if (result === 'conflict') continue
    // The same key with a different request is a client bug, not a retry.
    if (result.start !== input.start || result.serviceId !== input.serviceId) throw new AppError('invalid')
    return toReceipt(result, business)
  }
  return refuseTaken(deps, sandboxId, business.id, selection, input.start)
}

/** Reserves one run of the double-booking test, so that the 20 requests after it are not cut short. */
export async function startRace(deps: Deps, sandboxId: string): Promise<{ size: number; guard: Guard }> {
  if (!(await deps.store.peek(sandboxId, deps.now()))) throw new AppError('expired')
  await limit(deps, `races:${sandboxId}`, RACES_PER_MINUTE - 1)
  return { size: RACE_SIZE, guard: deps.store.guard }
}

async function ownBooking(deps: Deps, token: string) {
  const found = await deps.store.findEntryByToken(token, deps.now())
  if (!found) throw new AppError('not_found')
  return found
}

export async function readBooking(
  deps: Deps,
  token: string,
): Promise<Receipt & { business: Business; sandboxId: string }> {
  const [{ sandboxId, entry }, catalog] = await Promise.all([ownBooking(deps, token), readCatalog(deps)])
  const business = catalog[entry.business]
  return { ...toReceipt(entry, business), business, sandboxId }
}

export async function changeBooking(deps: Deps, token: string, input: ManageInput): Promise<Receipt> {
  const { sandboxId, entry } = await ownBooking(deps, token)
  await limit(deps, `book:${sandboxId}`, 30)
  if (entry.status !== 'booked') throw new AppError('not_changeable')
  const now = deps.now()
  const { business, settings } = contextOf(await loadSnapshot(deps, sandboxId), entry.business, now)
  if (now > changeUntil(entry, business)) throw new AppError('too_late')

  if (input.action === 'cancel') {
    const result = await deps.store.updateEntry(sandboxId, entry.id, { status: 'cancelled' }, ['booked'])
    if (result.kind !== 'updated') throw new AppError('not_changeable')
    await offerFreedTime(deps, sandboxId, entry)
    return toReceipt(result.entry, business)
  }

  const context = { business: asAgreed(business, entry), settings, now }
  const selection = { serviceId: entry.serviceId ?? '', resourceId: input.resourceId }
  const checked = checkRules(context, selection, input.start)
  if ('reason' in checked) throw new AppError('unavailable', { reason: checked.reason })
  const result = await deps.store.updateEntry(
    sandboxId,
    entry.id,
    { resourceId: input.resourceId, ...checked.slot, price: checked.price },
    ['booked'],
  )
  if (result.kind === 'missing') throw new AppError('not_changeable')
  if (result.kind === 'conflict') return refuseTaken(deps, sandboxId, entry.business, selection, input.start)
  await offerFreedTime(deps, sandboxId, entry)
  return toReceipt(result.entry, business)
}

export async function joinWaitingList(deps: Deps, sandboxId: string, input: WaitingInput): Promise<WaitingReceipt> {
  const snapshot = await openForChange(deps, sandboxId, 'book', 30)
  const now = deps.now()
  const context = contextOf(snapshot, input.business, now)
  if (candidates(context.business, input).length === 0) throw new AppError('unavailable', { reason: 'not_offered' })
  if (!bookableDates(context.business, context.settings, now).includes(input.date)) {
    throw new AppError('unavailable', { reason: 'horizon' })
  }
  const { name, ...rest } = input
  const result = await deps.store.insertWaiting(
    sandboxId,
    {
      ...rest,
      id: deps.newId(),
      customer: { en: name, ar: name },
      status: 'waiting',
      entryId: null,
      createdAt: now,
      token: deps.newId(),
    },
    now,
  )
  if (result === 'gone') throw new AppError('expired')
  if (result === 'full') throw new AppError('full')
  return { id: result.id, token: result.token }
}

/** Accepts a held offer, or leaves the list. Either way the hold is settled in one conditional update. */
export async function answerWaiting(
  deps: Deps,
  token: string,
  input: OfferInput,
): Promise<{ waiting: StoredWaiting['status']; receipt: Receipt | null }> {
  const found = await deps.store.findWaitingByToken(token, deps.now())
  if (!found) throw new AppError('not_found')
  const { sandboxId, waiting } = found
  await limit(deps, `book:${sandboxId}`, 30)

  if (input.action === 'leave') {
    await deps.store.updateWaiting(sandboxId, waiting.id, { status: 'left', entryId: null }, ['waiting', 'offered'])
    if (waiting.entryId) {
      const freed = await deps.store.updateEntry(sandboxId, waiting.entryId, { status: 'cancelled' }, ['offered'])
      if (freed.kind === 'updated') await offerFreedTime(deps, sandboxId, freed.entry)
    }
    return { waiting: 'left', receipt: null }
  }

  if (waiting.status !== 'offered' || !waiting.entryId) throw new AppError('offer_gone')
  const snapshot = await loadSnapshot(deps, sandboxId)
  const held = snapshot.entries.find(({ id }) => id === waiting.entryId)
  if (!held?.offerExpiresAt || held.offerExpiresAt <= deps.now()) throw new AppError('offer_gone')
  const result = await deps.store.updateEntry(sandboxId, held.id, { status: 'booked' }, ['offered'])
  if (result.kind !== 'updated') throw new AppError('offer_gone')
  await deps.store.updateWaiting(sandboxId, waiting.id, { status: 'accepted', entryId: held.id }, ['offered'])
  return { waiting: 'accepted', receipt: toReceipt(result.entry, catalogOf(snapshot.content)[held.business]) }
}
