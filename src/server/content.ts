import { BUSINESSES } from '@/domain/catalog'
import { NONE_RETIRED, ORIGINAL, publish, toCatalog, type Content, type Published } from '@/domain/content'
import type { Business, Catalog, Settings } from '@/domain/types'
import { publishedSchema } from '@/lib/content-schema'
import { SANDBOX_LIFETIME } from '@/lib/limits'
import { AppError } from './errors'
import type { Deps } from './sandbox'
import type { ContentRow, DemoCount, StoredSettings } from './store/types'

const NOTHING_PUBLISHED: Published = { content: null, retired: NONE_RETIRED }

/** Null when the stored document no longer fits the rules, for example after a change to the code. */
function parse(row: ContentRow | null): Published | null {
  if (!row) return NOTHING_PUBLISHED
  const parsed = publishedSchema.safeParse(row.doc)
  if (parsed.success) return parsed.data
  console.error(`Published content version ${row.version} is not valid. Showing the original data.`, parsed.error.issues[0])
  return null
}

export const toPublished = (row: ContentRow | null): Published => parse(row) ?? NOTHING_PUBLISHED
export const catalogOf = (row: ContentRow | null): Catalog => toCatalog(toPublished(row))

export async function readCatalog({ store }: Deps): Promise<Catalog> {
  return catalogOf(await store.readContent())
}

const isSameDay = (a: Settings['week'][number], b: Settings['week'][number] | undefined) =>
  a.from === b?.from &&
  a.to === b.to &&
  a.closed === b.closed &&
  a.breaks.length === b.breaks.length &&
  a.breaks.every((range, index) => range.from === b.breaks[index]!.from && range.to === b.breaks[index]!.to)

/**
 * The visitor's own hours, or else the published ones. A sandbox starts with the original
 * hours and gets the mark when they are saved. One from before the mark existed counts as
 * changed when it differs from the original.
 */
export function settingsOf({ saved, ...stored }: StoredSettings, business: Business): Settings {
  const original = BUSINESSES[business.id].defaults
  const isOwn =
    saved || stored.bufferMin !== original.bufferMin || !stored.week.every((day, index) => isSameDay(day, original.week[index]))
  return isOwn ? stored : business.defaults
}

/** What the dashboard works on. */
export type EditorContent = {
  version: number
  content: Content
  savedAt: number | null
  isOriginal: boolean
  /** The stored document could not be used, so the site shows the original data. */
  isBroken: boolean
}

function toEditor(row: ContentRow | null): EditorContent {
  const published = parse(row)
  const content = published?.content ?? null
  return {
    version: row?.version ?? 0,
    content: content ?? ORIGINAL,
    savedAt: row?.savedAt ?? null,
    isOriginal: content === null,
    isBroken: published === null,
  }
}

export async function readDashboard(deps: Deps): Promise<{ editor: EditorContent; count: DemoCount }> {
  const [row, count] = await Promise.all([deps.store.readContent(), deps.store.countDemos(deps.now())])
  return { editor: toEditor(row), count }
}

/** Publishes for everyone at once, unless someone else did since `version` was read. */
export async function saveContent(
  deps: Deps,
  { version, content }: { version: number; content: Content | null },
): Promise<EditorContent> {
  const now = deps.now()
  const current = await deps.store.readContent()
  if ((current?.version ?? 0) !== version) throw new AppError('outdated')
  const next = publish(toPublished(current), content, now, SANDBOX_LIFETIME)
  const saved = await deps.store.saveContent(next, version, now)
  if (!saved) throw new AppError('outdated')
  return toEditor(saved)
}
