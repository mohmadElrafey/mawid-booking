'use client'

import { useId, useState, type FormEvent } from 'react'
import { findResource } from '@/domain/catalog'
import { ANY } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import { NAME_MAX } from '@/lib/limits'
import type { Booking } from './use-booking'

type Props = { booking: Booking; onSubmit: () => void }

/** Name and one button. A refusal appears here, with the nearest times still free. */
export function ConfirmPanel({ booking, onSubmit }: Props) {
  const { lang, t, f } = useLanguage()
  const nameId = useId()
  const errorId = useId()
  const [isMissing, setMissing] = useState(false)
  const { week, picked, name, isSending, error, alternatives, selection } = booking
  const personId = selection.resourceId === ANY ? picked?.free[0] : selection.resourceId
  const person = findResource(week.business, personId ?? '')

  function submit(event: FormEvent) {
    event.preventDefault()
    setMissing(name.trim() === '')
    if (name.trim() !== '' && picked) onSubmit()
  }

  return (
    <form className="confirm" noValidate onSubmit={submit}>
      <p className="flex items-baseline justify-between gap-3">
        {picked ? (
          <>
            <span className="font-semibold">
              {f.range(picked.start, picked.end)}
              <span className="block text-sm font-normal text-(--soft)">
                {f.list(f.day(booking.date), person?.name[lang])}
              </span>
            </span>
            <span className="font-display text-xl whitespace-nowrap">{f.money(picked.price)}</span>
          </>
        ) : (
          <span className="text-(--soft)">{t.booking.pickTime}</span>
        )}
      </p>
      <div className="flex gap-2">
        <label htmlFor={nameId} className="sr-only">
          {t.booking.name}
        </label>
        <input
          id={nameId}
          className="input min-w-0 grow"
          value={name}
          maxLength={NAME_MAX}
          autoComplete="name"
          placeholder={t.booking.namePlaceholder}
          aria-invalid={isMissing}
          aria-describedby={isMissing ? errorId : undefined}
          onChange={(event) => {
            setMissing(false)
            booking.setName(event.target.value)
          }}
        />
        <button type="submit" className="button" disabled={!picked} aria-busy={isSending}>
          {isSending ? t.booking.sending : t.booking.book(picked ? f.time(picked.start) : '')}
        </button>
      </div>
      <div aria-live="polite" className="empty:hidden">
        {isMissing && (
          <p id={errorId} className="problem">
            {t.booking.nameMissing}
          </p>
        )}
        {error && !booking.isChoiceGone && (
          <p className="problem">
            {error.code === 'offline' ? t.offline : t.errors[error.code]}
            {error.details.reason && ` ${t.reasons[error.details.reason]}.`}
          </p>
        )}
        {alternatives.length > 0 && (
          <div className="mt-2">
            <p className="text-sm">{t.booking.nearest}</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {alternatives.map(({ start, resourceId }) => (
                <li key={`${start}-${resourceId}`}>
                  <button type="button" className="chip px-3" onClick={() => booking.pick(start, resourceId)}>
                    <span className="font-semibold">{f.time(start)}</span>
                    <span className="chip-detail">{findResource(week.business, resourceId)?.name[lang]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </form>
  )
}
