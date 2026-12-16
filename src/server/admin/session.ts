import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { MINUTE, type Instant } from '@/domain/types'

export const SESSION_LIFETIME = 7 * 24 * 60 * MINUTE

const PASSWORD_MIN = 12
const SECRET_MIN = 32

export type AdminConfig = { password: string; secret: string }
type Environment = { ADMIN_PASSWORD?: string; SESSION_SECRET?: string }

/** Null unless both values are set and long enough. There is no default in any environment. */
export function adminConfig(env: Environment = process.env as Environment): AdminConfig | null {
  const { ADMIN_PASSWORD: password = '', SESSION_SECRET: secret = '' } = env
  return password.length >= PASSWORD_MIN && secret.length >= SECRET_MIN ? { password, secret } : null
}

const hmac = (key: string | Buffer, value: string) => createHmac('sha256', key).update(value).digest()

/** Both values go into the key, so changing either one ends every session. */
const signatureOf = ({ password, secret }: AdminConfig, payload: string) =>
  hmac(hmac(secret, `mawid-admin-session:${password}`), payload)

/** Compares digests of one length, so the time taken says nothing about the password. */
export function isPassword(config: AdminConfig, attempt: string): boolean {
  return timingSafeEqual(hmac(config.secret, attempt), hmac(config.secret, config.password))
}

export function createSession(config: AdminConfig, now: Instant): string {
  const payload = `${now + SESSION_LIFETIME}.${randomBytes(12).toString('base64url')}`
  return `${payload}.${signatureOf(config, payload).toString('base64url')}`
}

export function isSession(config: AdminConfig, token: string | undefined, now: Instant): boolean {
  const [, payload, expiresAt, signature] = /^((\d{13})\.[\w-]{16})\.([\w-]{43})$/.exec(token ?? '') ?? []
  if (!payload || !signature) return false
  const given = Buffer.from(signature, 'base64url')
  const expected = signatureOf(config, payload)
  return given.length === expected.length && timingSafeEqual(given, expected) && Number(expiresAt) > now
}
