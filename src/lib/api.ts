import type { ErrorBody, ErrorCode, ErrorDetails } from '@/server/errors'
import type { Receipt, WaitingReceipt } from '@/server/bookings'
import type { BookingInput, ManageInput, OfferInput, OwnerChangeInput, OwnerEntryInput, SettingsInput, WaitingInput } from '@/server/schemas'
import type { SandboxView, ViewKind } from '@/server/views'
import type { Entry } from '@/domain/types'
import type { Guard } from '@/server/store/types'

/** A refusal from the server, or `offline` when there was no answer at all. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | 'offline',
    readonly details: ErrorDetails = {},
  ) {
    super(code)
  }
}

export const toApiError = (error: unknown) => (error instanceof ApiError ? error : new ApiError('offline'))

async function toError(response: Response): Promise<ApiError> {
  try {
    const { error } = (await response.json()) as ErrorBody
    return new ApiError(error.code, error)
  } catch {
    return new ApiError('server')
  }
}

export async function send<Result>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body: unknown = {}): Promise<Result> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw await toError(response)
  return (await response.json()) as Result
}

export type Versions = Pick<SandboxView, 'version' | 'contentVersion'>

/** Null means nothing changed since these versions. */
export async function fetchState(id: string, kind: ViewKind, known: Versions): Promise<SandboxView | null> {
  const response = await fetch(`/api/sandboxes/${id}/state?view=${kind}`, {
    headers: { 'If-None-Match': `W/"v${known.version}.${known.contentVersion}-${kind}"` },
    cache: 'no-store',
  })
  if (response.status === 304) return null
  if (!response.ok) throw await toError(response)
  return (await response.json()) as SandboxView
}

export const api = {
  book: (id: string, input: Omit<BookingInput, 'race'> & { race?: boolean }) =>
    send<Receipt>('POST', `sandboxes/${id}/bookings`, input),
  startRace: (id: string) => send<{ size: number; guard: Guard }>('POST', `sandboxes/${id}/race`),
  joinWaiting: (id: string, input: WaitingInput) => send<WaitingReceipt>('POST', `sandboxes/${id}/waiting`, input),
  answerWaiting: (token: string, input: OfferInput) =>
    send<{ receipt: Receipt | null }>('PATCH', `waiting/${token}`, input),
  addEntry: (id: string, input: OwnerEntryInput) => send<{ entry: Entry }>('POST', `sandboxes/${id}/entries`, input),
  changeEntry: (id: string, entryId: string, input: OwnerChangeInput) =>
    send<{ entry: Entry }>('PATCH', `sandboxes/${id}/entries/${entryId}`, input),
  saveSettings: (id: string, input: SettingsInput) => send<{ saved: true }>('PUT', `sandboxes/${id}/settings`, input),
  manage: (token: string, input: ManageInput) => send<Receipt>('PATCH', `manage/${token}`, input),
}

export const newClientKey = () => crypto.randomUUID()
