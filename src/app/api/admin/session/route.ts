import { z } from 'zod'
import { adminWrite, sessionCookie, signIn } from '@/server/admin/access'
import { getDeps } from '@/server/deps'
import { ok, readBody } from '@/server/http'

const signInInput = z.strictObject({ password: z.string().max(200) })

function withCookie(response: Response, token: string): Response {
  response.headers.set('Set-Cookie', sessionCookie(token))
  return response
}

export const POST = adminWrite(async (request, config) => {
  const { password } = await readBody(request, signInInput)
  return withCookie(ok({ signedIn: true }), await signIn(getDeps(), config, password, request.headers))
})

export const DELETE = adminWrite(async () => withCookie(ok({ signedIn: false }), ''))
