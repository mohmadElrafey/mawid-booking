import { z } from 'zod'
import { BUSINESS_IDS } from '@/domain/types'
import { isLocalDate } from '@/domain/time'
import { NAME_MAX, NOTE_MAX } from '@/lib/limits'
import { cleaned, settings } from '@/lib/validation'

const name = cleaned(NAME_MAX).pipe(z.string().min(1))
const business = z.enum(BUSINESS_IDS)
const shortId = z.string().min(1).max(40)
const clientKey = z.string().regex(/^[\w-]{8,64}$/)
const instant = z
  .number()
  .int()
  .min(1_600_000_000_000)
  .max(4_100_000_000_000)
  .refine((value) => value % 300_000 === 0, 'Times are on 5 minute steps')
const durationMin = z.number().int().min(10).max(600).multipleOf(5)

export const bookingInput = z.strictObject({
  business,
  serviceId: shortId,
  resourceId: shortId,
  start: instant,
  name,
  clientKey,
  race: z.boolean().default(false),
})

export const ownerEntryInput = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('booking'),
    business,
    serviceId: shortId,
    resourceId: shortId,
    start: instant,
    name,
    clientKey,
  }),
  z.strictObject({
    kind: z.literal('block'),
    business,
    resourceId: shortId,
    start: instant,
    durationMin,
    note: cleaned(NOTE_MAX),
    clientKey,
  }),
])

export const ownerChangeInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('move'), resourceId: shortId, start: instant, durationMin }),
  z.strictObject({ action: z.literal('status'), status: z.enum(['booked', 'arrived', 'no_show']) }),
  z.strictObject({ action: z.literal('cancel') }),
])

export const settingsInput = z.strictObject({ business, settings })

export const waitingInput = z.strictObject({
  business,
  serviceId: shortId,
  resourceId: shortId,
  date: z.string().refine(isLocalDate),
  name,
  clientKey,
})

export const manageInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('cancel') }),
  z.strictObject({ action: z.literal('reschedule'), resourceId: shortId, start: instant }),
])

export const offerInput = z.strictObject({ action: z.enum(['accept', 'leave']) })

export type BookingInput = z.infer<typeof bookingInput>
export type OwnerEntryInput = z.infer<typeof ownerEntryInput>
export type OwnerChangeInput = z.infer<typeof ownerChangeInput>
export type SettingsInput = z.infer<typeof settingsInput>
export type WaitingInput = z.infer<typeof waitingInput>
export type ManageInput = z.infer<typeof manageInput>
export type OfferInput = z.infer<typeof offerInput>
