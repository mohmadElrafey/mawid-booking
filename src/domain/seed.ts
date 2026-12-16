import { BUSINESSES, offers } from './catalog'
import { bookableDates, resourceDay } from './hours'
import { priceFor } from './pricing'
import {
  BUSINESS_IDS,
  MINUTE,
  type Business,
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

function fillPart(part: Interval, resource: Resource, filler: Filler): Omit<Entry, 'id'>[] {
  const { business, random, now, density, isFull, date } = filler
  const bufferMin = business.defaults.bufferMin
  const step = (isFull ? 5 : business.id === 'barber' ? 15 : 30) * MINUTE
  const entries: Omit<Entry, 'id'>[] = []
  let start = part.start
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

/** A believable week around `now`: busy, with room left, and one day that is completely full. */
export function seedEntries(sandboxId: string, now: Instant): Entry[] {
  const drafts = BUSINESS_IDS.flatMap((businessId) => {
    const business = BUSINESSES[businessId]
    const random = randomFrom(`${sandboxId}:${businessId}`)
    const dates = bookableDates(business, business.defaults, now)
    const isOpen = (date: LocalDate) =>
      business.resources.some((resource) => resourceDay(business, business.defaults, resource, date))
    const fullDate = dates.slice(2).find(isOpen)
    return dates.flatMap((date, index) =>
      business.resources.flatMap((resource) => {
        const day = resourceDay(business, business.defaults, resource, date)
        // A pitch is let for far longer at a time, so the same chance would fill it almost completely.
        const density = (DENSITY[index] ?? 0.4) * (businessId === 'pitch' ? 0.62 : 1)
        const filler = { business, random, now, density, isFull: date === fullDate, date }
        return day ? day.working.flatMap((part) => fillPart(part, resource, filler)) : []
      }),
    )
  })
  return drafts.map((draft, index) => ({ ...draft, id: `s${index.toString(36)}` }))
}
