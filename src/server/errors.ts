import type { Alternative, RuleReason } from '@/domain/availability'
import type { EntryKind, Instant, Text } from '@/domain/types'

export type Clash = { kind: EntryKind; customer: Text; start: Instant; end: Instant }

export type ErrorCode =
  | 'invalid'
  | 'expired'
  | 'not_found'
  | 'taken'
  | 'unavailable'
  | 'too_late'
  | 'too_early'
  | 'not_changeable'
  | 'offer_gone'
  | 'full'
  | 'rate_limited'
  | 'server'

export type ErrorDetails = { reason?: RuleReason; alternatives?: Alternative[]; clash?: Clash }

export type ErrorBody = { error: ErrorDetails & { code: ErrorCode } }

const STATUS: Record<ErrorCode, number> = {
  invalid: 400,
  expired: 410,
  not_found: 404,
  taken: 409,
  unavailable: 409,
  too_late: 403,
  too_early: 409,
  not_changeable: 409,
  offer_gone: 410,
  full: 403,
  rate_limited: 429,
  server: 500,
}

/** An expected refusal, sent to the client as it is. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details: ErrorDetails = {},
  ) {
    super(code)
  }

  get status(): number {
    return STATUS[this.code]
  }
}
