import { bookOnline } from '@/server/bookings'
import { getDeps } from '@/server/deps'
import { assertId, ok, readBody, route } from '@/server/http'
import { bookingInput } from '@/server/schemas'

export const POST = route<{ id: string }>(async (request, { id }) =>
  ok(await bookOnline(getDeps(), assertId(id), await readBody(request, bookingInput)), 201),
)
