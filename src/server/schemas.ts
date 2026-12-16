import { z } from 'zod'
import { BUSINESS_IDS } from '@/domain/types'
import { isLocalDate } from '@/domain/time'
import { NAME_MAX, NOTE_MAX } from '@/lib/limits'

// Control characters and bidi overrides can disguise text in a calendar someone else reads.
const UNSAFE_TEXT = /[\p{Cc}\p{Cf}]/gu
const cleaned = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((value) => value.replace(UNSAFE_TEXT, '').replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max))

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

const wallRange = z
  .strictObject({
    from: z.number().int().min(0).max(1439).multipleOf(15),
    to: z.number().int().min(15).max(1800).multipleOf(15),
  })
  .refine(({ from, to }) => to > from, 'A range ends after it starts')

const dayHours = z
  .strictObject({
    from: z.number().int().min(0).max(1425).multipleOf(15),
    to: z.number().int().min(15).max(1800).multipleOf(15),
    closed: z.boolean(),
    breaks: z.array(wallRange).max(3),
  })
  .refine(({ from, to, closed }) => closed || (to > from && to - from <= 1440), 'Opening hours end after they start')

export const settingsInput = z.strictObject({
  business,
  settings: z.strictObject({
    week: z.array(dayHours).length(7),
    bufferMin: z.number().int().min(0).max(30).multipleOf(5),
  }),
})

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
