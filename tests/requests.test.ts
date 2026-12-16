import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { proxy } from '@/proxy'
import { AppError } from '@/server/errors'
import { readBody } from '@/server/http'

describe('opening a page', () => {
  const open = (headers: Record<string, string>) => proxy(new NextRequest('https://mawid.test/', { headers }))
  const from = (site: string, dest: string) => open({ 'sec-fetch-site': site, 'sec-fetch-dest': dest })

  it.each(['image', 'iframe', 'empty', 'script'])('refuses to be loaded as %s by another site, which would create a demo', (dest) => {
    const response = from('cross-site', dest)
    expect(response.status).toBe(403)
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it.each([
    ['a link on another site', { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document' }],
    ['the address bar', { 'sec-fetch-site': 'none', 'sec-fetch-dest': 'document' }],
    ['a refresh by the page itself', { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty' }],
    ['a browser or preview that does not say', {}],
  ])('opens from %s', (_, headers) => {
    const response = open(headers as Record<string, string>)
    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toContain('mawid_demo=')
  })
})

describe('reading a body', () => {
  const post = (body: BodyInit) =>
    new Request('https://mawid.test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit)

  it('reads JSON up to the limit, also when a character is split between two parts', async () => {
    const bytes = new TextEncoder().encode(JSON.stringify('موعد'))
    const parts = () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
          controller.close()
        },
      })
    expect(await readBody(post(parts()), z.string(), bytes.length)).toBe('موعد')
    await expect(readBody(post(parts()), z.string(), bytes.length - 1)).rejects.toThrow(AppError)
  })

  it('stops at the limit when the size was not announced', async () => {
    let sent = 0
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1
        if (sent > 1000) controller.close()
        else controller.enqueue(new Uint8Array(1024).fill(32))
      },
    })
    await expect(readBody(post(endless), z.unknown(), 4096)).rejects.toThrow(AppError)
    expect(sent).toBeLessThan(10)
  })
})
