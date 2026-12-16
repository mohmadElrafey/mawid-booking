'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { CloseIcon } from './icons'
import { useLanguage } from './language'

/** A native modal dialog: focus stays inside, Escape closes it, and focus returns where it was. */
export function Dialog({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const { t } = useLanguage()
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const opener = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="sheet"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onPointerDown={(event) => {
        if (event.target === ref.current) onClose()
      }}
    >
      <div className="flex max-h-[inherit] flex-col gap-4 overflow-y-auto p-5">
        <header className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-display text-2xl leading-tight">
            {title}
          </h2>
          <button type="button" className="icon-button -me-2 -mt-1" aria-label={t.close} onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
