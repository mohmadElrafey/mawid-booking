import { MINUTE } from '@/domain/types'
import { ADMIN_COOKIE } from '@/lib/cookies'
import { AppError } from '../errors'
import { addressKey, route } from '../http'
import type { Deps } from '../sandbox'
import { adminConfig, createSession, isPassword, isSession, SESSION_LIFETIME, type AdminConfig } from './session'

const WINDOW = 10 * MINUTE
const TRIES_PER_ADDRESS = 8
const TRIES_IN_TOTAL = 60

function requireConfig(): AdminConfig {
  const config = adminConfig()
  if (!config) throw new AppError('not_configured')
  return config
}

function cookieOf(request: Request, name: string): string | undefined {
  const pairs = request.headers.get('cookie')?.split(';') ?? []
  return pairs.map((pair) => pair.trim().split('=')).find(([key]) => key === name)?.[1]
}

/** A browser sends `Origin` with every write, and a page cannot change it. */
function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin') ?? ''
  if (!URL.canParse(origin) || new URL(origin).host !== request.headers.get('host')) throw new AppError('forbidden')
}

/** A write from the dashboard's own pages, with the dashboard set up. Signing in needs no more than this. */
export const adminWrite = (work: (request: Request, config: AdminConfig) => Promise<Response>) =>
  route(async (request) => {
    const config = requireConfig()
    assertSameOrigin(request)
    return work(request, config)
  })

export const isSignedIn = (config: AdminConfig, token: string | undefined) => isSession(config, token, Date.now())

/** A write by someone who is signed in. Every route checks this itself. */
export const signedInWrite = (work: (request: Request) => Promise<Response>) =>
  adminWrite(async (request, config) => {
    if (!isSignedIn(config, cookieOf(request, ADMIN_COOKIE))) throw new AppError('signed_out')
    return work(request)
  })

/** Counts every try, right or wrong. One address reaches its own limit long before it uses up everyone's. */
export async function signIn(deps: Deps, config: AdminConfig, password: string, headers: Headers): Promise<string> {
  const now = deps.now()
  const hit = (key: string, limit: number) => deps.store.hit(key, limit, WINDOW, now)
  if (!(await hit(`signin:${addressKey(headers)}`, TRIES_PER_ADDRESS))) throw new AppError('locked')
  if (!(await hit('signin', TRIES_IN_TOTAL))) throw new AppError('locked')
  if (!isPassword(config, password)) throw new AppError('wrong_password')
  return createSession(config, now)
}

/** An empty token clears the cookie. */
export function sessionCookie(token: string): string {
  const maxAge = token ? SESSION_LIFETIME / 1000 : 0
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${ADMIN_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`
}
