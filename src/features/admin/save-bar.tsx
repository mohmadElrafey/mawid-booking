'use client'

import { useState } from 'react'
import type { BusinessId } from '@/domain/types'
import { CheckIcon } from '@/features/shared/icons'
import { useLanguage } from '@/features/shared/language'
import { ConfirmDialog } from './confirm-dialog'
import { useAdminText } from './fields'
import { SiteLink } from './site-link'
import type { Editor } from './use-editor'

/** Always in reach while something is unsaved, and says when the site has it. */
export function SaveBar({ editor, businessId }: { editor: Editor; businessId: BusinessId }) {
  const { t } = useLanguage()
  const a = useAdminText()
  const [isAsking, setAsking] = useState(false)
  const { isDirty, isSaving, isSaved, error, refusals, issues } = editor
  const isOutdated = error?.code === 'outdated'
  const message = isOutdated
    ? a.save.conflict
    : error
      ? error.code === 'offline'
        ? t.offline
        : t.errors[error.code]
      : refusals > 0 && issues.size > 0
        ? a.save.invalid(issues.size)
        : isDirty
          ? a.save.dirty
          : isSaved
            ? a.save.saved
            : null

  return (
    <div className="admin-save" data-empty={message === null || undefined} data-tone={error ? 'bad' : undefined}>
      <p role="status" className="flex min-w-0 items-center gap-2 font-semibold">
        {isSaved && !error && <CheckIcon />}
        {message}
      </p>
      {isOutdated ? (
        <button type="button" className="button-quiet" onClick={editor.reload}>
          {a.save.loadNewest}
        </button>
      ) : isDirty ? (
        <div className="ms-auto flex gap-2">
          <button type="button" className="button-quiet" disabled={isSaving} onClick={() => setAsking(true)}>
            {a.save.discard}
          </button>
          <button type="button" className="admin-publish" aria-busy={isSaving} onClick={() => void editor.save()}>
            {isSaving ? a.save.sending : a.save.submit}
          </button>
        </div>
      ) : (
        isSaved && <SiteLink businessId={businessId} />
      )}
      {isAsking && (
        <ConfirmDialog
          title={a.save.discardAsk}
          hint={a.save.discardHint}
          yes={a.save.discard}
          no={a.list.keep}
          onYes={editor.discard}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  )
}
