'use client'

import { useState, type FormEvent } from 'react'
import { calendarResources, serviceName } from '@/domain/catalog'
import { MINUTE, type Business, type Entry, type Instant, type Interval } from '@/domain/types'
import { Dialog } from '@/features/shared/dialog'
import { useLanguage } from '@/features/shared/language'
import { SelectField, steps } from './time-select'
import type { Owner } from './use-owner'

type Props = { business: Business; entry: Entry; frame: Interval; now: Instant; owner: Owner; onClose: () => void }

const EARLY = 60 * MINUTE

/** Everything dragging can do, and the rest, without dragging. */
export function EntryDialog({ business, entry, frame, now, owner, onClose }: Props) {
  const { lang, t, f } = useLanguage()
  const isBlock = entry.kind === 'block'
  const isOffer = entry.status === 'offered'
  const service = serviceName(business, entry.serviceId)[lang]
  const customer = entry.customer[lang]

  async function close(work: Promise<boolean>) {
    onClose()
    await work
  }

  return (
    <Dialog title={customer || t.owner.blocked} onClose={onClose}>
      <div>
        <p className="font-semibold">{f.range(entry.start, entry.end)}</p>
        <p className="text-sm text-(--soft)">
          {isBlock ? t.owner.blocked : f.list(service, f.money(entry.price), t.entry[entry.source])}
        </p>
        {entry.status !== 'booked' && <p className="text-sm text-(--soft)">{t.statuses[entry.status]}</p>}
      </div>

      {!isBlock && !isOffer && (
        <div className="flex flex-wrap gap-2">
          {entry.status !== 'arrived' && (
            <button
              type="button"
              className="button"
              disabled={entry.start - EARLY > now}
              onClick={() => void close(owner.mark(entry, 'arrived'))}
            >
              {t.entry.arrived}
            </button>
          )}
          {entry.status !== 'no_show' && (
            <button
              type="button"
              className="button-quiet"
              disabled={entry.start > now}
              onClick={() => void close(owner.mark(entry, 'no_show'))}
            >
              {t.entry.noShow}
            </button>
          )}
          {entry.status !== 'booked' && (
            <button type="button" className="button-quiet" onClick={() => void close(owner.mark(entry, 'booked'))}>
              {t.entry.undo}
            </button>
          )}
          {entry.start - EARLY > now && <p className="basis-full text-sm text-(--soft)">{t.entry.early}</p>}
        </div>
      )}

      {(entry.status === 'booked' || entry.status === 'arrived') && (
        <MoveForm business={business} entry={entry} frame={frame} onMove={(to) => void close(owner.move(entry, to))} />
      )}

      <button type="button" className="button-danger self-start" onClick={() => void close(owner.cancel(entry))}>
        {isBlock ? t.entry.unblock : isOffer ? t.entry.withdraw : t.entry.cancel}
      </button>
    </Dialog>
  )
}

type MoveProps = {
  business: Business
  entry: Entry
  frame: Interval
  onMove: (to: Interval & { resourceId: string }) => void
}

function MoveForm({ business, entry, frame, onMove }: MoveProps) {
  const { lang, t, f } = useLanguage()
  const [resourceId, setResourceId] = useState(entry.resourceId)
  const [start, setStart] = useState(entry.start)
  const length = (entry.end - entry.start) / MINUTE
  const [minutes, setMinutes] = useState(length)
  const isSame = resourceId === entry.resourceId && start === entry.start && minutes === length

  function submit(event: FormEvent) {
    event.preventDefault()
    onMove({ resourceId, start, end: start + minutes * MINUTE })
  }

  return (
    <form className="flex flex-col gap-3 border-t border-(--line) pt-4" onSubmit={submit}>
      <h3 className="font-semibold">{t.entry.move}</h3>
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label={t.entry.column[business.id]}
          value={resourceId}
          options={calendarResources(business, [entry]).map(({ id, name }) => ({ value: id, label: name[lang] }))}
          onChange={setResourceId}
        />
        <SelectField
          label={t.entry.length}
          value={minutes}
          options={steps(15, 180, 15, length).map((value) => ({ value, label: f.duration(value) }))}
          onChange={(value) => setMinutes(Number(value))}
        />
        <div className="col-span-2">
          <SelectField
            label={t.entry.start}
            value={start}
            options={steps(frame.start, frame.end - 15 * MINUTE, 15 * MINUTE, entry.start).map((value) => ({
              value,
              label: f.time(value),
            }))}
            onChange={(value) => setStart(Number(value))}
          />
        </div>
      </div>
      <button type="submit" className="button self-start" disabled={isSame}>
        {t.entry.save}
      </button>
    </form>
  )
}
