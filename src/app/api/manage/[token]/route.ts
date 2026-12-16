import { changeBooking } from '@/server/bookings'
import { getDeps } from '@/server/deps'
import { assertId, ok, readBody, route } from '@/server/http'
import { manageInput } from '@/server/schemas'

export const PATCH = route<{ token: string }>(async (request, { token }) =>
  ok(await changeBooking(getDeps(), assertId(token), await readBody(request, manageInput))),
)
