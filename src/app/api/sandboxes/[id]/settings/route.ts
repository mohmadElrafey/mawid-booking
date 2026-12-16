import { getDeps } from '@/server/deps'
import { assertId, ok, readBody, route } from '@/server/http'
import { saveSettings } from '@/server/owner'
import { settingsInput } from '@/server/schemas'

export const PUT = route<{ id: string }>(async (request, { id }) => {
  await saveSettings(getDeps(), assertId(id), await readBody(request, settingsInput))
  return ok({ saved: true })
})
