import { getDeps } from '@/server/deps'
import { assertId, ok, readBody, route } from '@/server/http'
import { addEntry } from '@/server/owner'
import { ownerEntryInput } from '@/server/schemas'

export const POST = route<{ id: string }>(async (request, { id }) =>
  ok({ entry: await addEntry(getDeps(), assertId(id), await readBody(request, ownerEntryInput)) }, 201),
)
