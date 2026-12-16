import { z } from 'zod'
import { offers } from '@/domain/catalog'
import type { BusinessContent } from '@/domain/content'
import { ANY } from '@/domain/types'
import { CONTENT_LIMITS as LIMITS, PITCH_SIZES } from './limits'
import { cleaned, settings, wallRange } from './validation'

/** What a message can say. Any other issue is a value that the forms cannot produce. */
export const ISSUES = [
  'required',
  'bothLanguages',
  'number',
  'step5',
  'endsBeforeStart',
  'runsIntoNextDay',
  'allClosed',
  'noService',
  'noResource',
  'notOffered',
  'offersNothing',
] as const
export type Issue = (typeof ISSUES)[number]

const filled = (max: number) => cleaned(max).pipe(z.string().min(1, 'required'))
const text = (max: number) => z.strictObject({ en: filled(max), ar: filled(max) })

const optionalText = (max: number) =>
  z.strictObject({ en: cleaned(max), ar: cleaned(max) }).superRefine(({ en, ar }, context) => {
    if (Boolean(en) === Boolean(ar)) return
    context.addIssue({ code: 'custom', path: [en ? 'ar' : 'en'], message: 'bothLanguages' })
  })

const whole = ({ min, max }: { min: number; max: number }) =>
  z.number('number').int('number').min(min, 'number').max(max, 'number')

const id = z
  .string()
  .regex(/^[\w-]{1,40}$/)
  .refine((value) => value !== ANY)

const service = {
  id,
  name: text(LIMITS.serviceName),
  durationMin: whole(LIMITS.duration).multipleOf(5, 'step5'),
  hidden: z.boolean(),
}

const resource = {
  id,
  name: text(LIMITS.resourceName),
  detail: optionalText(LIMITS.detail),
  serviceIds: z.array(id).max(LIMITS.services).optional(),
  shift: wallRange.optional(),
  breaks: z.array(wallRange).max(3),
  hidden: z.boolean(),
}

const shared = {
  name: text(LIMITS.businessName),
  tagline: text(LIMITS.tagline),
  defaults: settings,
  rules: z.strictObject({
    minNoticeMin: whole(LIMITS.minNoticeMin),
    horizonDays: whole(LIMITS.horizonDays),
    changeNoticeMin: whole(LIMITS.changeNoticeMin),
  }),
}

const barberService = z.strictObject({ ...service, price: whole(LIMITS.price) })
const barberResource = z.strictObject(resource)
const pitchService = z.strictObject(service)
const pitchResource = z.strictObject({
  ...resource,
  rate: z.strictObject({ base: whole(LIMITS.price), peak: whole(LIMITS.price) }),
  size: z.literal(PITCH_SIZES),
})

const hasDuplicates = (items: { id: string }[]) => new Set(items.map((item) => item.id)).size < items.length

/** What has to hold between the parts, so that every choice on the site leads to a time that can exist. */
function checkTogether({ services, resources, defaults }: BusinessContent, context: z.RefinementCtx<BusinessContent>) {
  const report = (path: (string | number)[], message: Issue | 'invalid') =>
    context.addIssue({ code: 'custom', path, message })

  if (hasDuplicates(services)) report(['services'], 'invalid')
  if (hasDuplicates(resources)) report(['resources'], 'invalid')

  const shownServices = services.filter(({ hidden }) => !hidden)
  const shownResources = resources.filter(({ hidden }) => !hidden)
  if (shownServices.length === 0) report(['services'], 'noService')
  if (shownResources.length === 0) report(['resources'], 'noResource')

  services.forEach((item, index) => {
    const isOffered = shownResources.some((other) => offers(other, item.id))
    if (!item.hidden && shownResources.length > 0 && !isOffered) report(['services', index, 'offered'], 'notOffered')
  })
  resources.forEach((item, index) => {
    const path = ['resources', index, 'serviceIds']
    if (item.serviceIds?.some((wanted) => !services.some((other) => other.id === wanted))) report(path, 'invalid')
    const hasWork = shownServices.some((other) => offers(item, other.id))
    if (!item.hidden && shownServices.length > 0 && !hasWork) report(path, 'offersNothing')
  })

  const { week } = defaults
  if (week.every(({ closed }) => closed)) report(['defaults', 'week'], 'allClosed')
  week.forEach((day, index) => {
    const next = week[(index + 1) % 7]!
    // Two business days at once would sell the same hour under two dates.
    if (!day.closed && !next.closed && day.to - 1440 > next.from) report(['defaults', 'week', index], 'runsIntoNextDay')
  })
}

const barber = z
  .strictObject({
    ...shared,
    services: z.array(barberService).max(LIMITS.services),
    resources: z.array(barberResource).max(LIMITS.resources),
  })
  .superRefine(checkTogether)

const pitch = z
  .strictObject({
    ...shared,
    peak: wallRange.optional(),
    services: z.array(pitchService).max(LIMITS.services),
    resources: z.array(pitchResource).max(LIMITS.resources),
  })
  .superRefine(checkTogether)

export const contentSchema = z.strictObject({ barber, pitch })

const dated = { retiredAt: z.number() }
const retired = z.strictObject({
  barber: z.strictObject({
    services: z.array(barberService.extend(dated)),
    resources: z.array(barberResource.extend(dated)),
  }),
  pitch: z.strictObject({
    services: z.array(pitchService.extend(dated)),
    resources: z.array(pitchResource.extend(dated)),
  }),
})

const nothing = () => ({ services: [], resources: [] })

/** Only names of deleted items depend on `retired`, so a problem there must not cost the rest. */
export const publishedSchema = z.object({
  content: contentSchema.nullable(),
  retired: retired.catch(() => ({ barber: nothing(), pitch: nothing() })),
})

export const saveContentInput = z.strictObject({ version: z.number().int().min(0), content: contentSchema.nullable() })
export type SaveContentInput = z.infer<typeof saveContentInput>
