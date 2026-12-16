export const NAME_MAX = 40
export const NOTE_MAX = 60

/** A visitor's demo is deleted after a day. */
export const SANDBOX_LIFETIME = 24 * 60 * 60_000

/** Bounds of what the dashboard may publish. The forms and the server read the same numbers. */
export const CONTENT_LIMITS = {
  businessName: 30,
  tagline: 48,
  serviceName: 28,
  resourceName: 20,
  detail: 20,
  services: 12,
  resources: 8,
  duration: { min: 10, max: 240 },
  price: { min: 0, max: 20_000 },
  horizonDays: { min: 1, max: 14 },
  /** Up to a day of notice for a booking, and up to a week for a change. */
  minNoticeMin: { min: 0, max: 1440 },
  changeNoticeMin: { min: 0, max: 10_080 },
} as const

export const PITCH_SIZES = [5, 7, 11] as const
