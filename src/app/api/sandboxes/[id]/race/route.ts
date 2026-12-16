import { startRace } from '@/server/bookings'
import { getDeps } from '@/server/deps'
import { assertId, ok, route } from '@/server/http'

export const POST = route<{ id: string }>(async (_request, { id }) => ok(await startRace(getDeps(), assertId(id))))
