import { BUSINESSES } from '@/domain/catalog'
import { wallToInstant } from '@/domain/time'
import { MINUTE, type Business, type DayHours, type Entry, type Settings } from '@/domain/types'

export const CAIRO = 'Africa/Cairo'
export const { barber, pitch } = BUSINESSES

/** `at('2026-12-17', '18:30')`; hours past 24 run into the next date. */
export function at(date: string, time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return wallToInstant(date, hours * 60 + minutes, CAIRO)
}

export const utc = (iso: string) => Date.parse(iso)

export function everyDay(hours: Partial<DayHours>, bufferMin = 0): Settings {
  const day: DayHours = { from: 600, to: 1320, closed: false, breaks: [], ...hours }
  return { bufferMin, week: Array.from({ length: 7 }, () => day) }
}

/** A business with two plain chairs and no personal breaks, so that tests state their own rules. */
export const plain: Business = {
  ...barber,
  rules: { ...barber.rules, minNoticeMin: 0 },
  services: [
    { id: 'cut', name: { en: 'Cut', ar: 'قص' }, durationMin: 30, price: 180 },
    { id: 'beard', name: { en: 'Beard', ar: 'دقن' }, durationMin: 20, price: 100 },
    { id: 'cut-beard', name: { en: 'Both', ar: 'شعر ودقن' }, durationMin: 45, price: 250 },
  ],
  resources: [
    { id: 'a', name: { en: 'A', ar: 'أ' }, detail: { en: '', ar: '' }, breaks: [] },
    { id: 'b', name: { en: 'B', ar: 'ب' }, detail: { en: '', ar: '' }, breaks: [] },
  ],
}

export function entry(patch: Partial<Entry> & Pick<Entry, 'start' | 'end'>): Entry {
  return {
    id: 'e1',
    business: 'barber',
    resourceId: 'a',
    kind: 'booking',
    status: 'booked',
    source: 'online',
    bufferMin: 0,
    serviceId: 'cut',
    customer: { en: 'Test', ar: 'تجربة' },
    price: 100,
    createdAt: 0,
    offerExpiresAt: null,
    ...patch,
  }
}

export const minutes = (count: number) => count * MINUTE
