import { joinWaitingList } from '@/server/bookings'
import { getDeps } from '@/server/deps'
import { assertId, ok, readBody, route } from '@/server/http'
import { waitingInput } from '@/server/schemas'

export const POST = route<{ id: string }>(async (request, { id }) =>
  ok(await joinWaitingList(getDeps(), assertId(id), await readBody(request, waitingInput)), 201),
)
