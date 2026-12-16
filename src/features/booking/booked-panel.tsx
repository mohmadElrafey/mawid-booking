'use client'

import Link from 'next/link'
import { findResource, findService } from '@/domain/catalog'
import { MINUTE, type Business } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import type { Receipt } from '@/server/bookings'

type Props = { business: Business; receipt: Receipt; onAnother: () => void; onSeeOwner?: () => void }

export function BookedPanel({ business, receipt, onAnother, onSeeOwner }: Props) {
  const { lang, t, f } = useLanguage()
  const { entry, token } = receipt
  const service = findService(business, entry.serviceId ?? '')?.name[lang] ?? ''
  const resource = findResource(business, entry.resourceId)?.name[lang] ?? ''
  return (
    <section className="confirm" aria-live="polite">
      <div>
        <h2 className="font-display text-2xl">{t.booking.booked}</h2>
        <p className="font-semibold">{f.range(entry.start, entry.end)}</p>
        <p className="text-sm text-(--soft)">
          {business.allowAny
            ? t.booking.bookedWith(service, resource)
            : t.booking.bookedOn(f.duration((entry.end - entry.start) / MINUTE), resource)}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {onSeeOwner && (
          <button type="button" className="button lg:hidden" onClick={onSeeOwner}>
            {t.booking.seeOwner}
          </button>
        )}
        <Link className="button-quiet" href={`/m/${token}`} prefetch={false}>
          {t.booking.manage}
        </Link>
        <button type="button" className="button-quiet" onClick={onAnother}>
          {t.booking.another}
        </button>
      </div>
    </section>
  )
}
