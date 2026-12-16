import { findResource, findService, offers } from './catalog'
import { bookableDates, businessDate, openWindow, resourceDay, type ResourceDay } from './hours'
import { overlaps, subtract, total } from './intervals'
import { priceFor } from './pricing'
import {
  ANY,
  holdEnd,
  isActive,
  MINUTE,
  type Business,
  type Entry,
  type Instant,
  type Interval,
  type LocalDate,
  type Resource,
  type Settings,
} from './types'

/** Reasons that follow from the rules alone, whoever else has booked. */
export type RuleReason = 'past' | 'notice' | 'horizon' | 'closed' | 'closing' | 'off' | 'break' | 'not_offered'
export type Reason = RuleReason | 'booked' | 'short'

/** Time taken on a resource, including the tidy-up buffer. */
export type Busy = Interval & { resourceId: string }

export type Selection = { serviceId: string; resourceId: string }

export type Start = {
  start: Instant
  end: Instant
  /** Resources that can take it, least busy first. Empty when unavailable. */
  free: string[]
  reason: Reason | null
  price: number
}

type Context = { business: Business; settings: Settings; now: Instant }

const GAP_ROUNDING = 5 * MINUTE
const MIN_SPACING = 20 * MINUTE

export function busyFrom(entries: Entry[], businessId: string): Busy[] {
  return entries
    .filter((entry) => entry.business === businessId && isActive(entry))
    .map((entry) => ({ resourceId: entry.resourceId, start: entry.start, end: holdEnd(entry) }))
}

export function candidates(business: Business, { serviceId, resourceId }: Selection): Resource[] {
  if (!findService(business, serviceId)) return []
  return business.resources.filter(
    (resource) => (resourceId === ANY || resource.id === resourceId) && offers(resource, serviceId),
  )
}

/**
 * A choice that can be booked, as near to `wanted` as the business allows. Without a
 * wish it is the first one offered. For pitches the pitch decides, elsewhere the service.
 */
export function closestSelection(business: Business, wanted: Selection | null): Selection {
  const resource = findResource(business, wanted?.resourceId ?? '')
  if (business.allowAny) {
    const service = findService(business, wanted?.serviceId ?? '') ?? business.services[0]!
    return { serviceId: service.id, resourceId: resource && offers(resource, service.id) ? resource.id : ANY }
  }
  const chosen = resource ?? business.resources[0]!
  const offered = business.services.filter(({ id }) => offers(chosen, id))
  const service = offered.find(({ id }) => id === wanted?.serviceId) ?? offered[0]!
  return { serviceId: service.id, resourceId: chosen.id }
}

/** The business date whose opening hours contain this instant. */
export function dateOfStart(business: Business, settings: Settings, start: Instant): LocalDate | null {
  const date = businessDate(business, settings, start)
  const open = openWindow(business, settings, date)
  return open && start >= open.start && start < open.end ? date : null
}

function ruleReason(day: ResourceDay, slot: Interval, context: Context): RuleReason | null {
  const { business, now } = context
  if (slot.start < now) return 'past'
  if (slot.start < now + business.rules.minNoticeMin * MINUTE) return 'notice'
  if (slot.start < day.open.start || slot.start >= day.open.end) return 'closed'
  if (slot.end > day.open.end) return 'closing'
  if (!day.shift || slot.start < day.shift.start || slot.end > day.shift.end) return 'off'
  // The buffer may run into a break or past closing time, but not the appointment.
  if (day.breaks.some((range) => overlaps(range, slot))) return 'break'
  return null
}

/**
 * Checks a requested start against every rule except existing bookings. Those are
 * deliberately left to the store, which is the only place that can decide them safely.
 */
export function checkRules(
  context: Context,
  selection: Selection,
  start: Instant,
): { reason: RuleReason } | { date: LocalDate; slot: Interval; resource: Resource; price: number } {
  const { business, settings, now } = context
  const service = findService(business, selection.serviceId)
  const resource = findResource(business, selection.resourceId)
  if (!service || !resource || !offers(resource, service.id)) return { reason: 'not_offered' }
  if (start < now) return { reason: 'past' }
  const date = dateOfStart(business, settings, start)
  const day = date && resourceDay(business, settings, resource, date)
  if (!date || !day) return { reason: 'closed' }
  if (!bookableDates(business, settings, now).includes(date)) return { reason: 'horizon' }
  const slot = { start, end: start + service.durationMin * MINUTE }
  const reason = ruleReason(day, slot, context)
  return reason ? { reason } : { date, slot, resource, price: priceFor(business, service, resource, date, slot) }
}

type Lane = { resource: Resource; day: ResourceDay; busy: Busy[]; load: number }

function laneReason(lane: Lane, slot: Interval, context: Context): Reason | null {
  const rule = ruleReason(lane.day, slot, context)
  if (rule) return rule
  const hold = { start: slot.start, end: slot.end + context.settings.bufferMin * MINUTE }
  const clash = lane.busy.filter((busy) => overlaps(busy, hold))
  if (clash.length === 0) return null
  return clash.some((busy) => busy.start <= slot.start) ? 'booked' : 'short'
}

/** With several people to choose from, the reason shown is the one closest to being bookable. */
const REASON_ORDER: Reason[] = [
  'past',
  'notice',
  'short',
  'booked',
  'break',
  'closing',
  'off',
  'closed',
  'horizon',
  'not_offered',
]

function pickReason(reasons: Reason[]): Reason {
  return REASON_ORDER.find((reason) => reasons.includes(reason)) ?? 'closed'
}

function evaluate(lanes: Lane[], start: Instant, date: LocalDate, durationMin: number, context: Context, serviceId: string): Start {
  const slot = { start, end: start + durationMin * MINUTE }
  const results = lanes.map((lane) => ({ lane, reason: laneReason(lane, slot, context) }))
  const free = results
    .filter(({ reason }) => reason === null)
    .map(({ lane }) => lane)
    .sort((a, b) => a.load - b.load)
  const service = findService(context.business, serviceId)
  const priced = (free[0] ?? lanes[0])?.resource
  return {
    ...slot,
    free: free.map((lane) => lane.resource.id),
    reason: free.length > 0 ? null : pickReason(results.map(({ reason }) => reason!)),
    price: priced ? priceFor(context.business, service, priced, date, slot) : 0,
  }
}

/**
 * Grid times never reach a gap like 13:05 to 13:40. Each such gap gets one start
 * of its own, at its beginning, so that the time can still be sold.
 */
function gapStarts(lanes: Lane[], grid: Instant[], durationMin: number, context: Context): Instant[] {
  const { business, settings, now } = context
  const duration = durationMin * MINUTE
  const buffer = settings.bufferMin * MINUTE
  const earliest = now + business.rules.minNoticeMin * MINUTE
  return lanes.flatMap((lane) =>
    lane.day.working.flatMap((part) =>
      subtract({ start: Math.max(part.start, earliest), end: part.end }, lane.busy)
        .filter((gap) => {
          // Only a following booking needs the buffer kept clear; a break or closing time does not.
          const latest = gap.end - duration - (gap.end === part.end ? 0 : buffer)
          return gap.start <= latest && !grid.some((start) => start >= gap.start && start <= latest)
        })
        .map((gap) => Math.ceil(gap.start / GAP_ROUNDING) * GAP_ROUNDING),
    ),
  )
}

/** Every start worth showing for a day, in order, free or with the reason it is not. */
export function dayStarts(context: Context, selection: Selection, date: LocalDate, busy: Busy[]): Start[] {
  const { business, settings } = context
  const open = openWindow(business, settings, date)
  const service = findService(business, selection.serviceId)
  if (!open || !service) return []

  const lanes = candidates(business, selection).flatMap((resource): Lane[] => {
    const day = resourceDay(business, settings, resource, date)
    if (!day) return []
    const own = busy.filter((item) => item.resourceId === resource.id && overlaps(item, open))
    return [{ resource, day, busy: own, load: total(own) }]
  })
  if (lanes.length === 0) return []

  const step = business.rules.stepMin * MINUTE
  const grid: Instant[] = []
  for (let start = open.start; start < open.end; start += step) grid.push(start)
  const evaluated = (start: Instant) => evaluate(lanes, start, date, service.durationMin, context, service.id)

  const onGrid = grid.map(evaluated)
  const extra: Start[] = []
  for (const start of [...new Set(gapStarts(lanes, grid, service.durationMin, context))].sort((a, b) => a - b)) {
    const isClear = [...onGrid, ...extra].every(
      (other) => other.free.length === 0 || Math.abs(other.start - start) >= MIN_SPACING,
    )
    const option = evaluated(start)
    if (isClear && option.free.length > 0) extra.push(option)
  }
  return [...onGrid.filter((option) => !extra.some(({ start }) => start === option.start)), ...extra].sort(
    (a, b) => a.start - b.start,
  )
}

export type Alternative = { start: Instant; resourceId: string }

/**
 * The nearest free times to one that was just lost: the same selection first, then
 * the same time with someone else. Returned in time order.
 */
export function nearestAlternatives(
  context: Context,
  selection: Selection,
  date: LocalDate,
  wanted: Instant,
  busy: Busy[],
  count = 3,
): Alternative[] {
  const near = (choice: Selection, distanceOffset: number) =>
    dayStarts(context, choice, date, busy)
      .filter((option) => option.free.length > 0)
      .map((option) => ({
        start: option.start,
        resourceId: option.free[0]!,
        distance: Math.abs(option.start - wanted) + distanceOffset,
      }))
  const others =
    selection.resourceId === ANY || !context.business.allowAny
      ? []
      : near({ ...selection, resourceId: ANY }, 1).filter(({ resourceId }) => resourceId !== selection.resourceId)
  return [...near(selection, 0), ...others]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count)
    .sort((a, b) => a.start - b.start)
    .map(({ start, resourceId }) => ({ start, resourceId }))
}

export type DaySummary = { date: LocalDate; state: 'open' | 'full' | 'closed'; filled: number }

/** How full each bookable day is, and whether the current selection still fits. */
export function summariseDay(context: Context, selection: Selection, date: LocalDate, busy: Busy[]): DaySummary {
  const { business, settings } = context
  const days = business.resources
    .map((resource) => ({ resource, day: resourceDay(business, settings, resource, date) }))
    .filter((item): item is { resource: Resource; day: ResourceDay } => item.day !== null)
  if (days.length === 0) return { date, state: 'closed', filled: 0 }
  const open = days.reduce((sum, { day }) => sum + total(day.working), 0)
  const left = days.reduce((sum, { resource, day }) => {
    const own = busy.filter((item) => item.resourceId === resource.id)
    return sum + total(day.working.flatMap((part) => subtract(part, own)))
  }, 0)
  const hasRoom = dayStarts(context, selection, date, busy).some((option) => option.free.length > 0)
  return { date, state: hasRoom ? 'open' : 'full', filled: open > 0 ? 1 - left / open : 0 }
}
