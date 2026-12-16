import { saveContentInput } from '@/lib/content-schema'
import { signedInWrite } from '@/server/admin/access'
import { saveContent } from '@/server/content'
import { getDeps } from '@/server/deps'
import { ok, readBody } from '@/server/http'

/** Room for the longest content that is allowed, in Arabic. */
const MAX_BODY = 64 * 1024

export const PUT = signedInWrite(async (request) =>
  ok(await saveContent(getDeps(), await readBody(request, saveContentInput, MAX_BODY))),
)
