'use client'

import { businessDate } from '@/domain/hours'
import { MINUTE, type Business, type Entry } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'

type Props = { business: Business; entry: Entry; service: string; resource: string }

/** The booking as a slip: its time is the largest thing on it. */
export function Ticket({ business, entry, service, resource }: Props) {
  const { lang, t, f } = useLanguage()
  const isCancelled = entry.status === 'cancelled'
  const date = businessDate(business, business.defaults, entry.start)
  const length = f.duration((entry.end - entry.start) / MINUTE)
  return (
    <section className="ticket" data-cancelled={isCancelled || undefined}>
      <div>
        <p className="text-lg">{f.day(date)}</p>
        <p className="ticket-time font-display">{f.time(entry.start)}</p>
        <p className="text-lg">{f.range(entry.start, entry.end)}</p>
      </div>
      <div>
        <p className="font-display text-2xl leading-tight">{business.name[lang]}</p>
        <p className="text-(--soft)">{business.tagline[lang]}</p>
        <p className="mt-2 font-semibold">
          {business.allowAny ? t.booking.bookedWith(service, resource) : t.booking.bookedOn(length, resource)}
        </p>
        <p>{entry.customer[lang]}</p>
        <p>
          {f.money(entry.price)} <span className="text-(--soft)">{t.manage.price}</span>
        </p>
      </div>
    </section>
  )
}
