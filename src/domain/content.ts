import { BUSINESSES } from './catalog'
import {
  BUSINESS_IDS,
  type Business,
  type BusinessId,
  type Catalog,
  type Instant,
  type Resource,
  type Rules,
  type Service,
} from './types'

/** An item stays in the content when it is hidden, so that it can be shown again as it was. */
export type ContentService = Service & { hidden: boolean }
export type ContentResource = Resource & { hidden: boolean }

/** The part of a business that its owner controls. The rest, such as the time zone, is fixed in the code. */
export type BusinessContent = Pick<Business, 'name' | 'tagline' | 'peak' | 'defaults'> & {
  services: ContentService[]
  resources: ContentResource[]
  rules: Omit<Rules, 'stepMin'>
}

export type Content = Record<BusinessId, BusinessContent>

type Dated<Item> = Item & { retiredAt: Instant }
export type Retired = Record<BusinessId, { services: Dated<ContentService>[]; resources: Dated<ContentResource>[] }>

/**
 * What is stored. `content` is null while the site shows the original data. `retired`
 * holds deleted items for as long as a demo with bookings on them can still be open.
 */
export type Published = { content: Content | null; retired: Retired }

const RETIRED_MAX = 60

function perBusiness<Value>(make: (id: BusinessId) => Value): Record<BusinessId, Value> {
  return Object.fromEntries(BUSINESS_IDS.map((id) => [id, make(id)])) as Record<BusinessId, Value>
}

export const NONE_RETIRED: Retired = perBusiness(() => ({ services: [], resources: [] }))

export const ORIGINAL: Content = perBusiness((id) => {
  const { name, tagline, peak, defaults, services, resources, rules } = BUSINESSES[id]
  const { minNoticeMin, horizonDays, changeNoticeMin } = rules
  return {
    name,
    tagline,
    ...(peak && { peak }),
    defaults,
    services: services.map((service) => ({ ...service, hidden: false })),
    resources: resources.map((resource) => ({ ...resource, hidden: false })),
    rules: { minNoticeMin, horizonDays, changeNoticeMin },
  }
})

const isShown = ({ hidden }: { hidden: boolean }) => !hidden

/** The businesses as the site uses them: `services` and `resources` hold only what can be booked. */
export function toCatalog({ content, retired }: Published): Catalog {
  return perBusiness((id) => {
    const own = (content ?? ORIGINAL)[id]
    const fixed = BUSINESSES[id]
    return {
      id,
      timeZone: fixed.timeZone,
      allowAny: fixed.allowAny,
      name: own.name,
      tagline: own.tagline,
      peak: own.peak,
      defaults: own.defaults,
      rules: { ...own.rules, stepMin: fixed.rules.stepMin },
      services: own.services.filter(isShown),
      resources: own.resources.filter(isShown),
      former: {
        services: [...own.services.filter(({ hidden }) => hidden), ...retired[id].services],
        resources: [...own.resources.filter(({ hidden }) => hidden), ...retired[id].resources],
      },
    }
  })
}

/** Keeps what `next` no longer has, next to what was deleted before and can still be needed. */
function retire<Item extends { id: string }>(
  next: Item[],
  previous: Item[],
  before: Dated<Item>[],
  now: Instant,
  keepFor: number,
): Dated<Item>[] {
  const kept = before.filter(({ retiredAt }) => retiredAt > now - keepFor)
  const isGone = ({ id }: Item) => !next.some((item) => item.id === id)
  return [...previous.map((item) => ({ ...item, retiredAt: now })), ...kept].filter(isGone).slice(0, RETIRED_MAX)
}

/** The next thing to store. Null content goes back to the original data. */
export function publish(current: Published, content: Content | null, now: Instant, keepFor: number): Published {
  const before = current.content ?? ORIGINAL
  const after = content ?? ORIGINAL
  return {
    content,
    retired: perBusiness((id) => ({
      services: retire(after[id].services, before[id].services, current.retired[id].services, now, keepFor),
      resources: retire(after[id].resources, before[id].resources, current.retired[id].resources, now, keepFor),
    })),
  }
}
