'use client'

import type { Start } from '@/domain/availability'
import { railRows } from '@/domain/rail'
import { MINUTE, type Business, type Instant, type Interval } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import { dayStyle, place } from '@/features/shared/layout'

type Props = {
  business: Business
  frame: Interval
  starts: Start[]
  dayEnd: Instant
  picked: Start | null
  label: string
  onPick: (start: Instant) => void
}

const LABEL_MIN = 18

/** The day as the customer sees it. Free and taken time are both drawn at their real length. */
export function TimeRail({ business, frame, starts, dayEnd, picked, label, onPick }: Props) {
  const { t, f } = useLanguage()
  const rows = railRows(starts, dayEnd, business.rules.stepMin).filter((row) => row.end > frame.start)
  const hasPeak = business.peak !== undefined
  return (
    <div className="rail" style={dayStyle(frame)}>
      <ul aria-label={label}>
        {rows.map((row) =>
          row.kind === 'free' ? (
            <li key={row.start} className="rail-row" style={place(frame, row)}>
              <button
                type="button"
                className="slot"
                aria-pressed={picked?.start === row.start}
                aria-label={t.booking.freeSlot(f.time(row.start), f.money(row.option.price))}
                onClick={() => onPick(row.start)}
              >
                <span className="font-display">{f.time(row.start)}</span>
                {hasPeak && <span className="text-xs">{f.money(row.option.price)}</span>}
              </button>
            </li>
          ) : (
            <li key={row.start} className="rail-row rail-closed" data-reason={row.reason} style={place(frame, row)}>
              <span className={(row.end - row.start) / MINUTE >= LABEL_MIN ? undefined : 'sr-only'}>
                {t.reasons[row.reason]}
              </span>
            </li>
          ),
        )}
      </ul>
      {picked && (
        <div className="picked" data-picked style={place(frame, picked)} aria-hidden="true">
          <span className="font-display">{f.time(picked.start)}</span>
          <span className="text-xs">{f.duration((picked.end - picked.start) / MINUTE)}</span>
        </div>
      )}
    </div>
  )
}
