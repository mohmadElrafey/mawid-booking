import { getDeps } from '@/server/deps'
import { assertId, route } from '@/server/http'
import { pollSandbox } from '@/server/sandbox'

/** Short polling: the two versions are the ETag, so an unchanged sandbox costs one small query and no body. */
export const GET = route<{ id: string }>(async (request, { id }) => {
  const kind = new URL(request.url).searchParams.get('view') === 'owner' ? 'owner' : 'public'
  const known = request.headers.get('if-none-match')?.match(/"v(\d+)\.(\d+)-(\w+)"/)
  const [version, content] = known?.[3] === kind ? [Number(known[1]), Number(known[2])] : [null, 0]
  const view = await pollSandbox(getDeps(), assertId(id), kind, version, content)
  const headers = { 'Cache-Control': 'private, no-cache', ETag: `W/"v${view?.version ?? version}.${view?.contentVersion ?? content}-${kind}"` }
  return view ? Response.json(view, { headers }) : new Response(null, { status: 304, headers })
})
