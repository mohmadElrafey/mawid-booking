import { z } from 'zod'

// Control characters and bidi overrides can disguise text in a calendar someone else reads.
// Half of a broken emoji (Cs) cannot be stored at all.
const UNSAFE_TEXT = /[\p{Cc}\p{Cf}\p{Cs}]/gu

export const cleaned = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((value) => value.replace(UNSAFE_TEXT, '').replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max))

export const wallRange = z
  .strictObject({
    from: z.number().int().min(0).max(1439).multipleOf(15),
    to: z.number().int().min(15).max(1800).multipleOf(15),
  })
  .refine(({ from, to }) => to > from, 'endsBeforeStart')

export const dayHours = z
  .strictObject({
    from: z.number().int().min(0).max(1425).multipleOf(15),
    to: z.number().int().min(15).max(1800).multipleOf(15),
    closed: z.boolean(),
    breaks: z.array(wallRange).max(3),
  })
  .refine(({ from, to, closed }) => closed || (to > from && to - from <= 1440), 'endsBeforeStart')

export const settings = z.strictObject({
  week: z.array(dayHours).length(7),
  bufferMin: z.number().int().min(0).max(30).multipleOf(5),
})
