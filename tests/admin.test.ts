import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PUT } from '@/app/api/admin/content/route'
import { DELETE, POST } from '@/app/api/admin/session/route'
import { ORIGINAL } from '@/domain/content'
import { MINUTE } from '@/domain/types'
import { adminConfig, createSession, isPassword, isSession, SESSION_LIFETIME } from '@/server/admin/session'

const PASSWORD = 'only-for-this-test'
const SECRET = 'a secret that is long enough for a test'
const config = { password: PASSWORD, secret: SECRET }
const NOW = Date.parse('2026-12-16T09:00:00Z')

describe('configuration', () => {
  it('needs both values, long enough, and has no default', () => {
    expect(adminConfig({})).toBeNull()
    expect(adminConfig({ ADMIN_PASSWORD: PASSWORD })).toBeNull()
    expect(adminConfig({ ADMIN_PASSWORD: 'x'.repeat(11), SESSION_SECRET: SECRET })).toBeNull()
    expect(adminConfig({ ADMIN_PASSWORD: PASSWORD, SESSION_SECRET: 'x'.repeat(31) })).toBeNull()
    expect(adminConfig({ ADMIN_PASSWORD: PASSWORD, SESSION_SECRET: SECRET })).toEqual(config)
  })
})

describe('session', () => {
  const token = createSession(config, NOW)

  it('holds for seven days and not a moment longer', () => {
    expect(isSession(config, token, NOW)).toBe(true)
    expect(isSession(config, token, NOW + SESSION_LIFETIME - 1)).toBe(true)
    expect(isSession(config, token, NOW + SESSION_LIFETIME)).toBe(false)
  })

  it('cannot be extended, shortened or made up', () => {
    const [expiresAt, nonce, signature] = token.split('.')
    const later = `${Number(expiresAt) + 1}.${nonce}.${signature}`
    const flipped = `${expiresAt}.${nonce}.${signature!.startsWith('A') ? 'B' : 'A'}${signature!.slice(1)}`
    for (const wrong of [undefined, '', 'x', later, flipped, `${expiresAt}.${nonce}`, `${token}x`, `${token}.${token}`]) {
      expect(isSession(config, wrong, NOW)).toBe(false)
    }
  })

  it('ends when the password or the secret changes', () => {
    expect(isSession({ ...config, password: 'another-password' }, token, NOW)).toBe(false)
    expect(isSession({ ...config, secret: `${SECRET}!` }, token, NOW)).toBe(false)
  })

  it('compares passwords of any length', () => {
    expect(isPassword(config, PASSWORD)).toBe(true)
    for (const wrong of ['', PASSWORD.slice(1), `${PASSWORD} `, 'x'.repeat(200)]) expect(isPassword(config, wrong)).toBe(false)
  })
})

describe('routes', () => {
  const context = { params: Promise.resolve({}) }
  const holder = globalThis as typeof globalThis & { mawidStore?: unknown }

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    vi.stubEnv('DATABASE_URL', '')
    vi.stubEnv('ADMIN_PASSWORD', PASSWORD)
    vi.stubEnv('SESSION_SECRET', SECRET)
    holder.mawidStore = undefined
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    holder.mawidStore = undefined
  })

  type Options = { origin?: string | null; cookie?: string; address?: string }
  function request(method: string, body: unknown, { origin = 'https://mawid.test', cookie, address = '1.1.1.1' }: Options = {}) {
    const headers = new Headers({ host: 'mawid.test', 'content-type': 'application/json', 'x-real-ip': address })
    if (origin) headers.set('origin', origin)
    if (cookie) headers.set('cookie', `other=1; ${cookie}`)
    return new Request('https://mawid.test/api/admin', { method, headers, body: JSON.stringify(body) })
  }
  const codeOf = async (response: Response) => ((await response.json()) as { error?: { code: string } }).error?.code
  const signIn = (password: string, options?: Options) => POST(request('POST', { password }, options), context)
  async function cookie() {
    const response = await signIn(PASSWORD)
    return response.headers.get('set-cookie')!.split(';')[0]!
  }
  const content = { version: 0, content: ORIGINAL }

  it('signs in with a cookie that scripts and other sites cannot use', async () => {
    const response = await signIn(PASSWORD)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    const set = response.headers.get('set-cookie')!
    for (const part of ['HttpOnly', 'SameSite=Strict', 'Path=/', 'Max-Age=604800']) expect(set).toContain(part)
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ALLOW_MEMORY_STORE', '1')
    expect((await signIn(PASSWORD)).headers.get('set-cookie')).toContain('; Secure')
    expect((await DELETE(request('DELETE', {}), context)).headers.get('set-cookie')).toContain('mawid_admin=; Path=/; Max-Age=0')
  })

  it('refuses everything while it is not configured', async () => {
    const signedIn = await cookie()
    vi.stubEnv('SESSION_SECRET', '')
    expect(await codeOf(await signIn(PASSWORD))).toBe('not_configured')
    expect(await codeOf(await PUT(request('PUT', content, { cookie: signedIn }), context))).toBe('not_configured')
  })

  it('saves only for a signed-in page of this site', async () => {
    const signedIn = await cookie()
    const put = async (options: Options) => {
      const response = await PUT(request('PUT', content, options), context)
      return [response.status, await codeOf(response)]
    }
    expect(await put({})).toEqual([401, 'signed_out'])
    expect(await put({ cookie: `${signedIn}x` })).toEqual([401, 'signed_out'])
    expect(await put({ cookie: signedIn, origin: 'https://elsewhere.test' })).toEqual([403, 'forbidden'])
    expect(await put({ cookie: signedIn, origin: null })).toEqual([403, 'forbidden'])
    expect(await put({ cookie: signedIn })).toEqual([200, undefined])
    expect(await put({ cookie: signedIn })).toEqual([409, 'outdated'])
    vi.setSystemTime(NOW + SESSION_LIFETIME)
    expect(await put({ cookie: signedIn })).toEqual([401, 'signed_out'])
  })

  it('refuses content that breaks a rule, and a body that is too large', async () => {
    const signedIn = await cookie()
    const broken = { version: 0, content: { ...ORIGINAL, barber: { ...ORIGINAL.barber, services: [] } } }
    expect(await codeOf(await PUT(request('PUT', broken, { cookie: signedIn }), context))).toBe('invalid')
    const large = { ...content, filler: 'x'.repeat(70_000) }
    expect(await codeOf(await PUT(request('PUT', large, { cookie: signedIn }), context))).toBe('invalid')
  })

  it('gives one answer to a wrong password, and stops an address after 8 tries', async () => {
    for (let index = 0; index < 8; index += 1) expect(await codeOf(await signIn('wrong'))).toBe('wrong_password')
    const locked = await signIn(PASSWORD)
    expect([locked.status, await codeOf(locked)]).toEqual([429, 'locked'])
    expect((await signIn(PASSWORD, { address: '2.2.2.2' })).status).toBe(200)
    vi.setSystemTime(NOW + 10 * MINUTE)
    expect((await signIn(PASSWORD)).status).toBe(200)
  })

  it('stops everyone after 60 tries from many addresses', async () => {
    for (let index = 0; index < 60; index += 1) await signIn('wrong', { address: `10.0.0.${index}` })
    expect(await codeOf(await signIn(PASSWORD, { address: '3.3.3.3' }))).toBe('locked')
  })
})
