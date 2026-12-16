import { BUSINESS_IDS, type BusinessId } from '@/domain/types'
import { readBooking, type Receipt } from './bookings'
import { getDeps } from './deps'
import { AppError } from './errors'
import { assertId } from './http'
import { readSandbox } from './sandbox'
import type { SandboxView, ViewKind } from './views'

export type BusinessParams = { demoId: string; business: string }

export async function loadBusinessPage(
  { demoId, business }: BusinessParams,
  kind: ViewKind,
): Promise<{ view: SandboxView; business: BusinessId }> {
  const known = BUSINESS_IDS.find((id) => id === business)
  const view = known && (await readSandbox(getDeps(), assertId(demoId), kind))
  if (!view) throw new AppError('not_found')
  return { view, business: known }
}

export async function loadBooking(token: string): Promise<{ view: SandboxView; receipt: Receipt }> {
  const deps = getDeps()
  const { sandboxId, ...receipt } = await readBooking(deps, assertId(token))
  const view = await readSandbox(deps, sandboxId, 'public')
  if (!view) throw new AppError('not_found')
  return { view, receipt }
}
