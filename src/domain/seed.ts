import { BUSINESSES, offers } from './catalog'
import { bookableDates, resourceDay } from './hours'
import { priceFor } from './pricing'
import {
  BUSINESS_IDS,
  holdEnd,
  MINUTE,
  type Business,
  type Catalog,
  type Entry,
  type Instant,
  type Interval,
  type LocalDate,
  type Resource,
  type Service,
  type Text,
} from './types'

const FIRST: [string, string][] = [
  ['Omar', 'عمر'], ['Youssef', 'يوسف'], ['Tarek', 'طارق'], ['Hany', 'هاني'], ['Seif', 'سيف'],
  ['Adham', 'أدهم'], ['Marwan', 'مروان'], ['Bassem', 'باسم'], ['Ziad', 'زياد'], ['Khaled', 'خالد'],
  ['Amr', 'عمرو'], ['Fady', 'فادي'], ['Ramy', 'رامي'], ['Nader', 'نادر'], ['Islam', 'إسلام'],
  ['Moaz', 'معاذ'], ['Sherif', 'شريف'], ['Taha', 'طه'], ['Peter', 'بيتر'], ['Anas', 'أنس'],
]
const LAST: [string, string][] = [
  ['Fathy', 'فتحي'], ['Nabil', 'نبيل'], ['Sabry', 'صبري'], ['Helmy', 'حلمي'], ['Lotfy', 'لطفي'],
  ['Wagdy', 'وجدي'], ['Samir', 'سمير'], ['Galal', 'جلال'], ['Rizk', 'رزق'], ['Shawky', 'شوقي'],
  ['Attia', 'عطية'], ['Zaki', 'زكي'],
]

/** Share of time sold per day from today. The rest stays open for the visitor. */
const DENSITY = [0.7, 0.58, 0.74, 0.5, 0.66, 0.42, 0.34]

const GRID = 5 * MINUTE

/** Well under the number of entries a demo may hold, whatever the catalogue, so that a visitor can still book. */
export const SEED_MAX = 440

/** Small seeded generator (mulberry32), so that a sandbox id always gives the same week. */
export function randomFrom(seed: string): () => number {
  let state = 2166136261
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

type Filler = {
  business: Business
  random: () => number
  now: Instant
  density: number
  isFull: boolean
  date: LocalDate
}

function pick<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]!
}

function customerName(random: () => number): Text {
  const [first, firstAr] = pick(FIRST, random)
  const [last, lastAr] = pick(LAST, random)
  return { en: `${first} ${last}`, ar: `${firstAr} ${lastAr}` }
}

/** On the full day short services are kept for leftovers, so a cancellation frees a useful gap. */
function chooseService(resource: Resource, room: number, { business, random, isFull }: Filler): Service | undefined {
  const fitting = business.services.filter(
    (service) => offers(resource, service.id) && service.durationMin * MINUTE <= room,
  )
  const long = fitting.filter((service) => service.durationMin >= 25)
  return fitting.length === 0 ? undefined : pick(isFull && long.length > 0 ? long : fitting, random)
}

type Draft = Omit<Entry, 'id'>

/** `freeFrom` is when the booking before this part, with its buffer, lets go of the resource. */
function fillPart(part: Interval, freeFrom: Instant, resource: Resource, filler: Filler): Draft[] {
  const { business, random, now, density, isFull, date } = filler
  const bufferMin = business.defaults.bufferMin
  const step = (isFull ? 5 : business.id === 'barber' ? 15 : 30) * MINUTE
  const entries: Draft[] = []
  let start = Math.max(part.start, Math.ceil(freeFrom / GRID) * GRID)
  while (start < part.end) {
    const service = chooseService(resource, part.end - start, filler)
    if (!service) break
    if (!isFull && random() > density) {
      start += 30 * MINUTE
      continue
    }
    const slot = { start, end: start + service.durationMin * MINUTE }
    const isPast = slot.start <= now
    entries.push({
      business: business.id,
      resourceId: resource.id,
      kind: 'booking',
      status: isPast ? (random() < 0.08 ? 'no_show' : 'arrived') : 'booked',
      source: random() < 0.75 ? 'online' : isPast ? 'walk_in' : 'owner',
      ...slot,
      bufferMin,
      serviceId: service.id,
      customer: customerName(random),
      price: priceFor(business, service, resource, date, slot),
      createdAt: now,
      offerExpiresAt: null,
    })
    start += Math.ceil(((service.durationMin + bufferMin) * MINUTE) / step) * step
  }
  return entries
}

/** Keeps `count` items, taken evenly from the whole list. */
function spread<T>(items: T[], count: number): T[] {
  const share = Math.min(1, count / items.length)
  return items.filter((_, index) => Math.floor((index + 1) * share) > Math.floor(index * share))
}

/** Thins a very long week. The full day stays whole for as long as it fits. */
function withinLimit(drafts: { draft: Draft; isFull: boolean }[]): Draft[] {
  if (drafts.length <= SEED_MAX) return drafts.map(({ draft }) => draft)
  const full = spread(drafts.filter(({ isFull }) => isFull), SEED_MAX)
  const rest = spread(drafts.filter(({ isFull }) => !isFull), SEED_MAX - full.length)
  return [...full, ...rest].map(({ draft }) => draft)
}

/** A believable week around `now`: busy, with room left, and one day that is completely full. */
export function seedEntries(sandboxId: string, now: Instant, catalog: Catalog = BUSINESSES): Entry[] {
  const drafts = BUSINESS_IDS.flatMap((businessId) => {
    const business = catalog[businessId]
    const random = randomFrom(`${sandboxId}:${businessId}`)
    const dates = bookableDates(business, business.defaults, now)
    const isOpen = (date: LocalDate) =>
      business.resources.some((resource) => resourceDay(business, business.defaults, resource, date))
    const fullDate = dates.slice(2).find(isOpen)
    const freeFrom = new Map<string, Instant>()
    return dates.flatMap((date, index) =>
      business.resources.flatMap((resource) => {
        const day = resourceDay(business, business.defaults, resource, date)
        // A pitch is let for far longer at a time, so the same chance would fill it almost completely.
        const density = (DENSITY[index] ?? 0.4) * (businessId === 'pitch' ? 0.62 : 1)
        const isFull = date === fullDate
        const filler = { business, random, now, density, isFull, date }
        return (day?.working ?? []).flatMap((part) => {
          const entries = fillPart(part, freeFrom.get(resource.id) ?? 0, resource, filler)
          const last = entries.at(-1)
          if (last) freeFrom.set(resource.id, holdEnd(last))
          return entries.map((draft) => ({ draft, isFull }))
        })
      }),
    )
  })
  return withinLimit(drafts).map((draft, index) => ({ ...draft, id: `s${index.toString(36)}` }))
}
