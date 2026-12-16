'use client'

import { useEffect, useMemo, useState } from 'react'
import type { BusinessContent, Content } from '@/domain/content'
import type { BusinessId } from '@/domain/types'
import { contentSchema, ISSUES, type Issue, type SaveContentInput } from '@/lib/content-schema'
import { toApiError, type ApiError } from '@/lib/api'
import type { EditorContent } from '@/server/content'
import { adminApi } from './api'

/** Problems by the path of their field, such as `barber.services.0.name.ar`. */
export type Issues = ReadonlyMap<string, Issue | 'invalid'>

function findIssues(content: Content): Issues {
  const found = new Map<string, Issue | 'invalid'>()
  for (const { path, message } of contentSchema.safeParse(content).error?.issues ?? []) {
    const key = path.join('.')
    if (!found.has(key)) found.set(key, ISSUES.find((issue) => issue === message) ?? 'invalid')
  }
  return found
}

const isSame = (a: Content, b: Content) => JSON.stringify(a) === JSON.stringify(b)

export type Editor = {
  /** What the site shows now. */
  live: EditorContent
  draft: Content
  issues: Issues
  /** Counts refused saves. From the first one on, every field shows its problem. */
  refusals: number
  isDirty: boolean
  isSaving: boolean
  isSaved: boolean
  error: ApiError | null
  change: (id: BusinessId, edit: (current: BusinessContent) => BusinessContent) => void
  save: () => Promise<void>
  restore: () => Promise<void>
  discard: () => void
  /** Sends the last refused request again, once signed in. */
  retry: () => Promise<void>
  dismissError: () => void
  /** Reads the page again. The caller has already said that the changes here may go. */
  reload: () => void
}

/** One draft of everything, saved as a whole, so that the site never shows half a change. */
export function useEditor(initial: EditorContent): Editor {
  const [live, setLive] = useState(initial)
  const [draft, setDraft] = useState(initial.content)
  const [refusals, setRefusals] = useState(0)
  const [isSaving, setSaving] = useState(false)
  const [isSaved, setSaved] = useState(false)
  const [isLeaving, setLeaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [lastSent, setLastSent] = useState<SaveContentInput['content']>(null)
  const issues = useMemo(() => findIssues(draft), [draft])
  const isDirty = useMemo(() => !isSame(draft, live.content), [draft, live])

  useEffect(() => {
    if (!isDirty || isLeaving) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty, isLeaving])

  useEffect(() => {
    if (isLeaving) window.location.reload()
  }, [isLeaving])

  async function send(content: SaveContentInput['content']) {
    if (isSaving) return
    setSaving(true)
    setError(null)
    setLastSent(content)
    try {
      const saved = await adminApi.save({ version: live.version, content })
      setLive(saved)
      // Anything typed while the answer was on its way stays, as a new change.
      setDraft((current) => (current === draft ? saved.content : current))
      setRefusals(0)
      setSaved(true)
    } catch (failure) {
      setError(toApiError(failure))
    } finally {
      setSaving(false)
    }
  }

  return {
    live,
    draft,
    issues,
    refusals,
    isDirty,
    isSaving,
    isSaved: isSaved && !isDirty,
    error,
    change: (id, edit) => {
      setSaved(false)
      setDraft((current) => ({ ...current, [id]: edit(current[id]) }))
    },
    save: async () => {
      const parsed = contentSchema.safeParse(draft)
      if (parsed.success) await send(parsed.data)
      else setRefusals((count) => count + 1)
    },
    restore: () => send(null),
    discard: () => {
      setDraft(live.content)
      setRefusals(0)
      setError(null)
    },
    retry: () => send(lastSent),
    dismissError: () => setError(null),
    reload: () => setLeaving(true),
  }
}
