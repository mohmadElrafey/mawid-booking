/** Instants are epoch milliseconds everywhere; wall times are minutes from local midnight. */
export type Instant = number
export type WallMinutes = number
/** Local calendar date, `YYYY-MM-DD`. */
export type LocalDate = string

export type Text = { en: string; ar: string }

export type Interval = { start: Instant; end: Instant }
export type WallRange = { from: WallMinutes; to: WallMinutes }

export const BUSINESS_IDS = ['barber', 'pitch'] as const
export type BusinessId = (typeof BUSINESS_IDS)[number]

export type Service = {
  id: string
  name: Text
  durationMin: number
  /** Fixed price. Omitted when the resource is charged by the hour. */
  price?: number
}

export type HourlyRate = { base: number; peak: number }

export type Resource = {
  id: string
  name: Text
  detail: Text
  /** Omitted means the resource offers every service. */
  serviceIds?: string[]
  /** Working hours inside the opening hours. Omitted means the whole day. */
  shift?: WallRange
  breaks: WallRange[]
  rate?: HourlyRate
  /** Players per side, for pitches. */
  size?: number
}

export type Rules = {
  stepMin: number
  minNoticeMin: number
  horizonDays: number
  /** Customers can change or cancel until this long before the start. */
  changeNoticeMin: number
}

/** `to` may pass 1440: a pitch that closes at 02:00 has `to = 1560`. */
export type DayHours = WallRange & { closed: boolean; breaks: WallRange[] }

export type Settings = {
  /** Indexed by weekday, Sunday first. */
  week: DayHours[]
  bufferMin: number
}

export type Business = {
  id: BusinessId
  name: Text
  tagline: Text
  timeZone: string
  services: Service[]
  resources: Resource[]
  /** Whether a customer may leave the choice of resource to the business. */
  allowAny: boolean
  peak?: WallRange
  rules: Rules
  defaults: Settings
  /** Hidden or deleted, so nothing new can be booked on them. Bookings made before still need their names. */
  former: { services: Service[]; resources: Resource[] }
}

export type Catalog = Record<BusinessId, Business>

export const ACTIVE_STATUSES = ['booked', 'arrived', 'offered'] as const
export type EntryStatus = (typeof ACTIVE_STATUSES)[number] | 'no_show' | 'cancelled'
export type EntryKind = 'booking' | 'block'
export type EntrySource = 'online' | 'walk_in' | 'owner'

/** Anything that takes time on a resource: an appointment, a held offer or blocked time. */
export type Entry = {
  id: string
  business: BusinessId
  resourceId: string
  kind: EntryKind
  status: EntryStatus
  source: EntrySource
  start: Instant
  end: Instant
  /** Tidy-up time after the entry, fixed when it was created. */
  bufferMin: number
  serviceId: string | null
  customer: Text
  price: number
  createdAt: Instant
  offerExpiresAt: Instant | null
}

export type WaitStatus = 'waiting' | 'offered' | 'accepted' | 'left'

export type Waiting = {
  id: string
  business: BusinessId
  date: LocalDate
  serviceId: string
  resourceId: string
  customer: Text
  status: WaitStatus
  entryId: string | null
  createdAt: Instant
}

export const ANY = 'any'
export const MINUTE = 60_000

export function isActive(entry: Pick<Entry, 'status'>): boolean {
  return (ACTIVE_STATUSES as readonly string[]).includes(entry.status)
}

export function holdEnd(entry: Pick<Entry, 'end' | 'bufferMin'>): Instant {
  return entry.end + entry.bufferMin * MINUTE
}
