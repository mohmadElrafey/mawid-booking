'use client'

import { findResource } from '@/domain/catalog'
import { ANY } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import type { Booking } from './use-booking'
import type { RaceTarget } from './use-race'

const CALLERS = 20

/** The slot the test aims at: the picked one, with "anyone" settled to one person, since a slot belongs to one. */
export function raceTarget({ week, selection, picked }: Booking): RaceTarget | null {
  const resourceId = selection.resourceId === ANY ? picked?.free[0] : selection.resourceId
  if (!picked || !resourceId) return null
  const { start, end } = picked
  return { business: week.business.id, serviceId: selection.serviceId, resourceId, start, end }
}

export function RaceButton({ booking, onRace }: { booking: Booking; onRace: (target: RaceTarget) => void }) {
  const { lang, t, f } = useLanguage()
  const target = raceTarget(booking)
  const person = findResource(booking.week.business, target?.resourceId ?? '')?.name[lang] ?? ''
  return (
    <button type="button" className="race-button" disabled={!target} onClick={() => target && onRace(target)}>
      <span className="race-crowd" aria-hidden="true">
        {Array.from({ length: CALLERS }, (_, index) => (
          <i key={index} />
        ))}
      </span>
      <span>
        <span className="block font-semibold">{t.race.button}</span>
        <span className="block text-sm">
          {target ? t.race.hint(CALLERS, f.time(target.start), person) : t.booking.pickTime}
        </span>
      </span>
    </button>
  )
}
