import { answerWaiting } from '@/server/bookings'
import { getDeps } from '@/server/deps'
import { assertId, ok, readBody, route } from '@/server/http'
import { offerInput } from '@/server/schemas'

export const PATCH = route<{ token: string }>(async (request, { token }) =>
  ok(await answerWaiting(getDeps(), assertId(token), await readBody(request, offerInput))),
)
