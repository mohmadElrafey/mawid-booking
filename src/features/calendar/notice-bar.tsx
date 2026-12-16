'use client'

import { useEffect } from 'react'
import { CloseIcon } from '@/features/shared/icons'
import { useLanguage } from '@/features/shared/language'
import type { Owner } from './use-owner'

const GOOD_MS = 4_000
const BAD_MS = 9_000

/** Says what happened to a change. A refusal stays longer, and both can be closed. */
export function NoticeBar({ owner }: { owner: Owner }) {
  const { t } = useLanguage()
  const { notice, dismiss } = owner

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(dismiss, notice.tone === 'good' ? GOOD_MS : BAD_MS)
    return () => clearTimeout(timer)
    // A new notice restarts the clock; `dismiss` changes on every render and must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice])

  return (
    <div className="notice-place" role="status">
      {notice && (
        <div key={notice.id} className="notice" data-tone={notice.tone}>
          <p>{notice.text}</p>
          <button type="button" className="icon-button" aria-label={t.close} onClick={dismiss}>
            <CloseIcon />
          </button>
        </div>
      )}
    </div>
  )
}
