'use client'

import { Dialog } from '@/features/shared/dialog'

type Props = { title: string; hint: string; yes: string; no: string; onYes: () => void; onClose: () => void }

export function ConfirmDialog({ title, hint, yes, no, onYes, onClose }: Props) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{hint}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="button"
          onClick={() => {
            onClose()
            onYes()
          }}
        >
          {yes}
        </button>
        <button type="button" className="button-quiet" onClick={onClose}>
          {no}
        </button>
      </div>
    </Dialog>
  )
}
