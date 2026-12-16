'use client'

import { useMemo, useState } from 'react'
import { asAgreed } from '@/domain/catalog'
import { dayFrame, upcomingFrame } from '@/domain/frame'
import { businessDate, openWindow } from '@/domain/hours'
import type { Business, Entry, Instant } from '@/domain/types'
import { DayStrip } from '@/features/booking/day-strip'
import { TimeRail } from '@/features/booking/time-rail'
import { useWeek } from '@/features/booking/use-day'
import { useLanguage } from '@/features/shared/language'
import type { SandboxView } from '@/server/views'

type Props = {
  view: SandboxView
  business: Business
  entry: Entry
  now: Instant
  isBusy: boolean
  onChoose: (start: Instant, resourceId: string) => void
  onClose: () => void
}

/** The same times as the booking page, with the booking's own slot counted as free. */
export function ChangeTime({ view, business: current, entry, now, isBusy, onChoose, onClose }: Props) {
  const { t, f } = useLanguage()
  const selection = { serviceId: entry.serviceId ?? '', resourceId: entry.resourceId }
  const business = useMemo(() => asAgreed(current, entry), [current, entry])
  const week = useWeek(view, business, selection, now, entry.id)
  const [date, setDate] = useState(() => businessDate(business, week.settings, entry.start))
  const [pickedAt, setPickedAt] = useState<Instant | null>(null)
  const starts = week.startsOn(date)
  const picked = starts.find((option) => option.start === pickedAt && option.free.length > 0) ?? null
  const open = openWindow(business, week.settings, date)
  const frame = upcomingFrame(dayFrame(business, week.settings, date, []), now)

  return (
    <section className="mt-5 border-t-2 border-(--ink) pt-4">
      <h2 className="mb-2 text-lg font-semibold">{t.manage.chooseNew}</h2>
      <DayStrip days={week.days} date={date} onChoose={setDate} />
      <div className="stage mt-3">
        {open ? (
          <TimeRail
            business={business}
            frame={frame}
            starts={starts}
            dayEnd={open.end}
            picked={picked}
            label={t.booking.timesFor(f.day(date))}
            onPick={setPickedAt}
          />
        ) : (
          <p className="py-4">{t.booking.closedOn(f.weekdayLong(date))}</p>
        )}
      </div>
      <div className="sticky bottom-0 z-10 flex flex-wrap gap-2 border-t border-(--line) bg-(--page) py-3">
        <button
          type="button"
          className="button"
          disabled={!picked || picked.start === entry.start}
          aria-busy={isBusy}
          onClick={() => picked && onChoose(picked.start, picked.free[0]!)}
        >
          {picked ? t.manage.moveTo(f.time(picked.start)) : t.booking.pickTime}
        </button>
        <button type="button" className="button-quiet" onClick={onClose}>
          {t.back}
        </button>
      </div>
    </section>
  )
}
