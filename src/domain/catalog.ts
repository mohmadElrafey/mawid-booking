import { MINUTE, type Business, type BusinessId, type Catalog, type DayHours, type Entry, type Resource, type Service, type Text, type WallRange } from './types'

const at = (hours: number, minutes = 0) => hours * 60 + minutes
const day = (from: number, to: number, breaks: WallRange[] = []): DayHours => ({ from, to, closed: false, breaks })

const barber: Business = {
  id: 'barber',
  name: { en: 'El Osta', ar: 'صالون الأسطى' },
  tagline: { en: 'Barbershop, Dokki', ar: 'حلاقة رجالي، الدقي' },
  timeZone: 'Africa/Cairo',
  allowAny: true,
  // Lengths leave room for the 5 minute buffer, so that bookings still start on the quarter hour.
  services: [
    { id: 'cut', name: { en: 'Haircut', ar: 'قص شعر' }, durationMin: 25, price: 180 },
    { id: 'beard', name: { en: 'Beard trim', ar: 'تحديد دقن' }, durationMin: 20, price: 100 },
    { id: 'cut-beard', name: { en: 'Haircut and beard', ar: 'شعر ودقن' }, durationMin: 40, price: 250 },
    { id: 'kids', name: { en: 'Kids haircut', ar: 'قص أطفال' }, durationMin: 25, price: 130 },
    { id: 'colour', name: { en: 'Hair colour', ar: 'صبغة شعر' }, durationMin: 70, price: 450 },
  ],
  resources: [
    {
      id: 'karim',
      name: { en: 'Karim', ar: 'كريم' },
      detail: { en: 'until 8 PM', ar: 'حتى 8 م' },
      serviceIds: ['cut', 'beard', 'cut-beard', 'kids'],
      shift: { from: at(11), to: at(20) },
      breaks: [{ from: at(15), to: at(15, 30) }],
    },
    {
      id: 'sameh',
      name: { en: 'Sameh', ar: 'سامح' },
      detail: { en: 'all day', ar: 'طول اليوم' },
      breaks: [{ from: at(16), to: at(16, 45) }],
    },
    {
      id: 'mina',
      name: { en: 'Mina', ar: 'مينا' },
      detail: { en: 'all day', ar: 'طول اليوم' },
      serviceIds: ['cut', 'beard', 'cut-beard', 'kids'],
      breaks: [{ from: at(17), to: at(17, 45) }],
    },
    {
      id: 'hassan',
      name: { en: 'Hassan', ar: 'حسن' },
      detail: { en: 'from 2 PM', ar: 'من 2 م' },
      shift: { from: at(14), to: at(23) },
      breaks: [{ from: at(19), to: at(19, 30) }],
    },
  ],
  rules: { stepMin: 30, minNoticeMin: 30, horizonDays: 7, changeNoticeMin: 120 },
  defaults: {
    bufferMin: 5,
    week: [
      day(at(11), at(23)),
      { ...day(at(11), at(23)), closed: true },
      day(at(11), at(23)),
      day(at(11), at(23)),
      day(at(11), at(23)),
      // Friday stops for the noon prayer.
      day(at(11), at(23), [{ from: at(12), to: at(13, 30) }]),
      day(at(11), at(23)),
    ],
  },
  former: { services: [], resources: [] },
}

const pitchDay = () => day(at(16), at(26))

const pitch: Business = {
  id: 'pitch',
  name: { en: 'El Rokneya', ar: 'ملاعب الركنية' },
  tagline: { en: 'Football pitches, Nasr City', ar: 'ملاعب كورة، مدينة نصر' },
  timeZone: 'Africa/Cairo',
  allowAny: false,
  peak: { from: at(19), to: at(24) },
  services: [
    { id: 'm60', name: { en: '60 minutes', ar: '60 دقيقة' }, durationMin: 60 },
    { id: 'm90', name: { en: '90 minutes', ar: '90 دقيقة' }, durationMin: 90 },
  ],
  resources: [
    {
      id: 'p1',
      name: { en: 'Pitch 1', ar: 'ملعب 1' },
      detail: { en: '5-a-side', ar: 'خماسي' },
      breaks: [],
      rate: { base: 300, peak: 440 },
      size: 5,
    },
    {
      id: 'p2',
      name: { en: 'Pitch 2', ar: 'ملعب 2' },
      detail: { en: '5-a-side', ar: 'خماسي' },
      breaks: [],
      rate: { base: 300, peak: 440 },
      size: 5,
    },
    {
      id: 'p3',
      name: { en: 'Pitch 3', ar: 'ملعب 3' },
      detail: { en: '7-a-side', ar: 'سباعي' },
      breaks: [],
      rate: { base: 460, peak: 640 },
      size: 7,
    },
    {
      id: 'p4',
      name: { en: 'Pitch 4', ar: 'ملعب 4' },
      detail: { en: '11-a-side', ar: 'قانوني 11' },
      breaks: [],
      rate: { base: 900, peak: 1300 },
      size: 11,
    },
  ],
  rules: { stepMin: 30, minNoticeMin: 60, horizonDays: 7, changeNoticeMin: 360 },
  defaults: {
    bufferMin: 0,
    week: [pitchDay(), pitchDay(), pitchDay(), pitchDay(), pitchDay(), pitchDay(), pitchDay()],
  },
  former: { services: [], resources: [] },
}

/** The original data. What the site shows is this until something else is published on the dashboard. */
export const BUSINESSES: Catalog = { barber, pitch }

export function findService(business: Business, id: string): Service | undefined {
  return business.services.find((service) => service.id === id)
}

export function findResource(business: Business, id: string): Resource | undefined {
  return business.resources.find((resource) => resource.id === id)
}

const GONE_SERVICE: Text = { en: 'Earlier service', ar: 'خدمة سابقة' }
const GONE_RESOURCE: Record<BusinessId, Text> = {
  barber: { en: 'Former barber', ar: 'حلاق سابق' },
  pitch: { en: 'Former pitch', ar: 'ملعب سابق' },
}

/** What an existing booking was made for, also when it can no longer be booked. */
export function serviceName(business: Business, id: string | null): Text {
  const known = [...business.services, ...business.former.services].find((service) => service.id === id)
  return known?.name ?? GONE_SERVICE
}

/** Whoever or whatever an existing booking is on, also when it can no longer be booked. */
export function bookedResource(business: Business, id: string): Resource {
  const known = findResource(business, id) ?? business.former.resources.find((resource) => resource.id === id)
  return known ?? { id, name: GONE_RESOURCE[business.id], detail: { en: '', ar: '' }, breaks: [] }
}

/** The columns of a calendar: everything on offer, then whatever else still has one of these entries. */
export function calendarResources(business: Business, entries: Entry[]): Resource[] {
  const others = entries.map(({ resourceId }) => resourceId).filter((id) => !findResource(business, id))
  return [...business.resources, ...[...new Set(others)].sort().map((id) => bookedResource(business, id))]
}

/** The business as one of its bookings knows it: with the length and price that were agreed. */
export function asAgreed(business: Business, entry: Entry): Business {
  const durationMin = (entry.end - entry.start) / MINUTE
  return {
    ...business,
    services: business.services.map((service) =>
      service.id === entry.serviceId
        ? { ...service, durationMin, ...(service.price !== undefined && { price: entry.price }) }
        : service,
    ),
  }
}

export function offers(resource: Resource, serviceId: string): boolean {
  return !resource.serviceIds || resource.serviceIds.includes(serviceId)
}
