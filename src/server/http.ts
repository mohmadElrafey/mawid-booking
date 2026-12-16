import type { z } from 'zod'
import { AppError, type ErrorBody, type ErrorCode } from './errors'
import { hashAddress, ID_PATTERN } from './ids'

const MAX_BODY = 8 * 1024
const RETRY_SECONDS: Partial<Record<ErrorCode, string>> = { rate_limited: '30', locked: '600' }

export const NO_STORE = { 'Cache-Control': 'private, no-store' }

type Handler<Params> = (request: Request, context: { params: Promise<Params> }) => Promise<Response>

/** Wraps a route: expected refusals become their status and code, anything else a plain 500. */
export function route<Params>(work: (request: Request, params: Params) => Promise<Response>): Handler<Params> {
  return async (request, context) => {
    const startedAt = performance.now()
    let response: Response
    try {
      response = await work(request, await context.params)
    } catch (error) {
      response = refuse(error)
    }
    response.headers.set('Server-Timing', `app;dur=${(performance.now() - startedAt).toFixed(1)}`)
    return response
  }
}

function refuse(error: unknown): Response {
  if (!(error instanceof AppError)) console.error(error)
  const known = error instanceof AppError ? error : new AppError('server')
  const body: ErrorBody = { error: { code: known.code, ...known.details } }
  const retry = RETRY_SECONDS[known.code]
  const headers = { ...NO_STORE, ...(retry && { 'Retry-After': retry }) }
  return Response.json(body, { status: known.status, headers })
}

export const ok = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE })

/** Reads a JSON body of limited size. Requiring the JSON type also keeps plain cross-site forms out. */
export async function readBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
  maxBytes = MAX_BODY,
): Promise<z.output<Schema>> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('invalid')
  if (Number(request.headers.get('content-length') ?? 0) > maxBytes) throw new AppError('invalid')
  const text = await readText(request, maxBytes)
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new AppError('invalid')
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) throw new AppError('invalid')
  return parsed.data
}

/** Gives up as soon as the body passes the limit. The length a client announces may be missing. */
async function readText(request: Request, maxBytes: number): Promise<string> {
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  for await (const part of request.body ?? []) {
    bytes += part.byteLength
    if (bytes > maxBytes) throw new AppError('invalid')
    text += decoder.decode(part, { stream: true })
  }
  return text + decoder.decode()
}

export function assertId(value: string): string {
  if (!ID_PATTERN.test(value)) throw new AppError('not_found')
  return value
}

export function addressKey(headers: Headers): string {
  const address = headers.get('x-real-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
  return hashAddress(address)
}
