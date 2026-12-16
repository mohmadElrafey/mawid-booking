import { intersect } from './intervals'
import { rangeToInterval } from './time'
import { MINUTE, type Business, type Interval, type LocalDate, type Resource, type Service } from './types'

const ROUND_TO = 5

/** Fixed price, or the hourly rate with each minute charged at the rate in force at that minute. */
export function priceFor(
  business: Business,
  service: Service | undefined,
  resource: Resource,
  date: LocalDate,
  slot: Interval,
): number {
  if (!resource.rate) return service?.price ?? 0
  const peak = business.peak && intersect(slot, rangeToInterval(date, business.peak, business.timeZone))
  const peakMin = peak ? (peak.end - peak.start) / MINUTE : 0
  const baseMin = (slot.end - slot.start) / MINUTE - peakMin
  const exact = (baseMin * resource.rate.base + peakMin * resource.rate.peak) / 60
  return Math.round(exact / ROUND_TO) * ROUND_TO
}
