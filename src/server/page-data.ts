import { BUSINESSES } from '@/domain/catalog'
import { BUSINESS_IDS, type BusinessId, type Catalog } from '@/domain/types'
import { readBooking, type Receipt } from './bookings'
import { readCatalog } from './content'
import { getDeps } from './deps'
import { AppError } from './errors'
import { assertId } from './http'
import { ensureSandbox, previewSandbox, readSandbox } from './sandbox'
import { StoreNotConfiguredError } from './store'
import type { SandboxView, ViewKind } from './views'

export type BusinessParams = { demoId: string; business: string }

/** The visitor's demo. When the database does not answer, the page still opens, with the original data. */
export async function openDemo(id: string, address: string): Promise<SandboxView> {
  const deps = getDeps()
  try {
    return await ensureSandbox(deps, id, address)
  } catch (error) {
    if (error instanceof AppError || error instanceof StoreNotConfiguredError) throw error
    console.error(error)
    return previewSandbox(id, deps.now())
  }
}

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
  const { sandboxId, business, ...receipt } = await readBooking(deps, assertId(token))
  const view = await readSandbox(deps, sandboxId, 'public')
  if (!view) throw new AppError('not_found')
  return { view, receipt }
}

/** For the title of a page, which must not fail when the storage does. */
export async function titleCatalog(): Promise<Catalog> {
  try {
    return await readCatalog(getDeps())
  } catch {
    return BUSINESSES
  }
}
