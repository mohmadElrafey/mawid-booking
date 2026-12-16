import { getDeps } from '@/server/deps'
import { assertId, route } from '@/server/http'
import { pollSandbox } from '@/server/sandbox'

/** Short polling: the version is the ETag, so an unchanged sandbox costs one small query and no body. */
export const GET = route<{ id: string }>(async (request, { id }) => {
  const kind = new URL(request.url).searchParams.get('view') === 'owner' ? 'owner' : 'public'
  const known = request.headers.get('if-none-match')?.match(/"v(\d+)-(\w+)"/)
  const version = known?.[2] === kind ? Number(known[1]) : null
  const view = await pollSandbox(getDeps(), assertId(id), kind, version)
  const headers = { 'Cache-Control': 'private, no-cache', ETag: `W/"v${view?.version ?? version}-${kind}"` }
  return view ? Response.json(view, { headers }) : new Response(null, { status: 304, headers })
})
