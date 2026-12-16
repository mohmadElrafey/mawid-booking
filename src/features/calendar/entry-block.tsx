'use client'

import type { CSSProperties } from 'react'
import { bookedResource, serviceName } from '@/domain/catalog'
import { MINUTE, type Business, type Entry, type Interval, type Resource } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import { place } from '@/features/shared/layout'
import type { Drag } from './use-drag'

type Props = {
  business: Business
  /** The columns of the calendar, in order. */
  resources: Resource[]
  entry: Entry
  frame: Interval
  drag: Drag
  isArriving: boolean
  isFresh: boolean
  onOpen: () => void
}

/** How many lines of text fit, by length in minutes. A single line holds name and service side by side. */
const linesFor = (minutes: number) => (minutes < 24 ? 0 : minutes < 45 ? 1 : minutes < 58 ? 2 : 3)

/** One entry. Its height is its length, and the striped tail is the time kept free after it. */
export function EntryBlock({ business, resources, entry, frame, drag, isArriving, isFresh, onOpen }: Props) {
  const { lang, t, f } = useLanguage()
  const draft = drag.draft?.entryId === entry.id ? drag.draft : null
  const shown = draft ?? entry
  const column = resources.findIndex(({ id }) => id === shown.resourceId)
  const minutes = (shown.end - shown.start) / MINUTE
  const person = bookedResource(business, shown.resourceId).name[lang]
  const customer = entry.customer[lang]
  const isBlock = entry.kind === 'block'
  const lines = linesFor(minutes)
  const title = isBlock ? customer || t.owner.blocked : entry.status === 'offered' ? t.owner.heldFor(customer) : customer
  const detail = isBlock ? (customer ? t.owner.blocked : '') : serviceName(business, entry.serviceId)[lang]
  const range = f.range(shown.start, shown.end)
  const state = isBlock ? 'block' : entry.status

  return (
    <li
      className="entry"
      data-entry={entry.id}
      data-state={state}
      data-dragging={draft?.by === 'pointer' || undefined}
      data-draft={draft?.by === 'keyboard' || undefined}
      data-arriving={isArriving || undefined}
      data-fresh={isFresh || undefined}
      style={
        {
          ...place(frame, shown),
          '--column': column,
          '--buffer': entry.bufferMin,
        } as CSSProperties
      }
    >
      <button
        type="button"
        className="entry-face"
        data-lines={lines}
        aria-label={f.list(title, detail, range, person, !isBlock && t.statuses[entry.status])}
        aria-describedby="calendar-keys"
        onClick={() => {
          if (!drag.consumeClick()) onOpen()
        }}
        onKeyDown={(event) => drag.onKeyDown(event, entry)}
        onBlur={() => draft?.by === 'keyboard' && drag.cancel()}
        {...drag.handlers(entry, 'move')}
      >
        <span className="entry-title">{draft ? range : title}</span>
        {(lines > 0 || !draft) && <span className="entry-detail">{draft ? title : detail}</span>}
        {lines === 3 && !draft && <span className="entry-detail">{range}</span>}
      </button>
      {drag.canMove(entry) && (
        <span className="entry-handle" title={t.owner.resize} aria-hidden="true" {...drag.handlers(entry, 'resize')} />
      )}
      {entry.bufferMin > 0 && state !== 'no_show' && <span className="entry-buffer" aria-hidden="true" />}
    </li>
  )
}
