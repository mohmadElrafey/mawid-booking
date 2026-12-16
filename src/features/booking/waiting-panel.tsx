'use client'

import { useId, useState, type FormEvent } from 'react'
import { findResource, findService } from '@/domain/catalog'
import type { Selection } from '@/domain/availability'
import type { Business, LocalDate } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import { NAME_MAX } from '@/lib/limits'
import type { Receipt } from '@/server/bookings'
import type { WaitingPlace } from './use-waiting'

type JoinProps = {
  waiting: WaitingPlace
  selection: Selection
  date: LocalDate
  name: string
  onName: (name: string) => void
}

/** Shown in place of the confirm panel when the chosen day has no time left. */
export function JoinWaiting({ waiting, selection, date, name, onName }: JoinProps) {
  const { t, f } = useLanguage()
  const nameId = useId()
  const [isMissing, setMissing] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    setMissing(name.trim() === '')
    if (name.trim() !== '') void waiting.join(selection, date, name)
  }

  return (
    <form className="confirm" noValidate onSubmit={submit}>
      <div>
        <h2 className="font-display text-xl">{t.waiting.title(f.weekdayLong(date))}</h2>
        <p className="text-sm">{t.waiting.hint}</p>
      </div>
      <label htmlFor={nameId} className="sr-only">
        {t.booking.name}
      </label>
      <input
        id={nameId}
        className="input"
        value={name}
        maxLength={NAME_MAX}
        autoComplete="name"
        placeholder={t.booking.namePlaceholder}
        aria-invalid={isMissing}
        onChange={(event) => {
          setMissing(false)
          onName(event.target.value)
        }}
      />
      <button type="submit" className="button" aria-busy={waiting.isBusy}>
        {t.waiting.join}
      </button>
      <div aria-live="polite" className="empty:hidden">
        {isMissing && <p className="problem">{t.booking.nameMissing}</p>}
        <WaitingError waiting={waiting} />
      </div>
    </form>
  )
}

type PlaceProps = { business: Business; waiting: WaitingPlace; showTip: boolean; onAccepted: (receipt: Receipt) => void }

/** The visitor's place in line, and the offer when one comes. */
export function WaitingStatus({ business, waiting, showTip, onAccepted }: PlaceProps) {
  const { lang, t, f } = useLanguage()
  const { mine, offer, place } = waiting
  if (!mine || mine.status === 'accepted') return null

  if (offer) {
    const person = findResource(business, offer.resourceId)?.name[lang] ?? ''
    return (
      <section className="confirm offer" aria-live="assertive">
        <div>
          <h2 className="font-display text-2xl">{t.waiting.offer(f.time(offer.start))}</h2>
          <p className="text-sm">{t.waiting.offerHint(person, f.time(offer.offerExpiresAt ?? offer.start))}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="button"
            aria-busy={waiting.isBusy}
            onClick={async () => {
              const receipt = await waiting.accept()
              if (receipt) onAccepted(receipt)
            }}
          >
            {t.waiting.accept}
          </button>
          <button type="button" className="button-quiet" onClick={() => void waiting.leave()}>
            {t.waiting.decline}
          </button>
        </div>
        <WaitingError waiting={waiting} />
      </section>
    )
  }

  const isOver = mine.status === 'left'
  const service = findService(business, mine.serviceId)?.name[lang] ?? ''
  return (
    <section className="confirm" aria-live="polite">
      <div>
        <h2 className="font-display text-xl">{isOver ? t.waiting.over : t.waiting.inLine(place)}</h2>
        {!isOver && <p className="text-sm">{t.waiting.inLineHint(service, f.day(mine.date))}</p>}
        {!isOver && showTip && <p className="mt-1 text-sm">{t.waiting.tryIt}</p>}
      </div>
      <button type="button" className="button-quiet" onClick={() => void waiting.leave()}>
        {isOver ? t.close : t.waiting.leave}
      </button>
      <WaitingError waiting={waiting} />
    </section>
  )
}

function WaitingError({ waiting }: { waiting: WaitingPlace }) {
  const { t } = useLanguage()
  if (!waiting.error) return null
  return <p className="problem">{waiting.error.code === 'offline' ? t.offline : t.errors[waiting.error.code]}</p>
}
