import { candidates, checkRules, dayStarts, type Busy } from './availability'
import { overlaps } from './intervals'
import { MINUTE, type Business, type Instant, type Interval, type Settings, type Waiting } from './types'

export const OFFER_MINUTES = 15

export type Offer = { waiting: Waiting; resourceId: string; slot: Interval; price: number }

type Context = { business: Business; settings: Settings; now: Instant }

/**
 * Finds who gets freed time: the first person in the queue whose service fits into
 * it. The start of the freed time is tried first so that no leftover is created.
 */
export function nextOffer(
  context: Context,
  freed: Interval & { resourceId: string; date: string },
  queue: Waiting[],
  busy: Busy[],
): Offer | null {
  const { business } = context
  const waitingHere = queue
    .filter((item) => item.business === business.id && item.date === freed.date && item.status === 'waiting')
    .sort((a, b) => a.createdAt - b.createdAt)

  for (const waiting of waitingHere) {
    const resource = candidates(business, waiting).find(({ id }) => id === freed.resourceId)
    if (!resource) continue
    const selection = { serviceId: waiting.serviceId, resourceId: resource.id }
    const listed = dayStarts(context, selection, freed.date, busy)
      .filter((option) => option.free.length > 0)
      .map((option) => option.start)
    for (const start of [freed.start, ...listed]) {
      const checked = checkRules(context, selection, start)
      if ('reason' in checked || !overlaps(checked.slot, freed)) continue
      const hold = { start, end: checked.slot.end + context.settings.bufferMin * MINUTE }
      const isFree = !busy.some((item) => item.resourceId === resource.id && overlaps(item, hold))
      if (isFree) return { waiting, resourceId: resource.id, slot: checked.slot, price: checked.price }
    }
  }
  return null
}
