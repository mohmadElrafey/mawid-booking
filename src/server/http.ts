import type { z } from 'zod'
import { AppError, type ErrorBody } from './errors'
import { hashAddress, ID_PATTERN } from './ids'

const MAX_BODY = 8 * 1024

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
  const retry = known.code === 'rate_limited' ? { 'Retry-After': '30' } : undefined
  return Response.json(body, { status: known.status, headers: { ...NO_STORE, ...retry } })
}

export const ok = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE })

/** Reads a JSON body of limited size. Requiring the JSON type also keeps plain cross-site forms out. */
export async function readBody<Schema extends z.ZodType>(request: Request, schema: Schema): Promise<z.output<Schema>> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('invalid')
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) throw new AppError('invalid')
  const text = await request.text()
  if (text.length > MAX_BODY) throw new AppError('invalid')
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

export function assertId(value: string): string {
  if (!ID_PATTERN.test(value)) throw new AppError('not_found')
  return value
}

export function addressKey(headers: Headers): string {
  const address = headers.get('x-real-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
  return hashAddress(address)
}
