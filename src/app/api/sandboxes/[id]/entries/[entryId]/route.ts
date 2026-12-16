import { getDeps } from '@/server/deps'
import { assertId, ok, readBody, route } from '@/server/http'
import { changeEntry } from '@/server/owner'
import { ownerChangeInput } from '@/server/schemas'

export const PATCH = route<{ id: string; entryId: string }>(async (request, { id, entryId }) =>
  ok({ entry: await changeEntry(getDeps(), assertId(id), entryId, await readBody(request, ownerChangeInput)) }),
)
