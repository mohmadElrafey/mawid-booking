'use client'

import type { DaySummary } from '@/domain/availability'
import type { LocalDate } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'

type Props = { days: DaySummary[]; date: LocalDate; onChoose: (date: LocalDate) => void }

/** The week. The bar under each day is its length already sold. */
export function DayStrip({ days, date, onChoose }: Props) {
  const { t, f } = useLanguage()
  return (
    <ol className="day-strip" aria-label={t.days}>
      {days.map(({ date: day, state, filled }) => {
        const note = state === 'closed' ? t.closed : state === 'full' ? t.full : null
        return (
          <li key={day} className="min-w-0">
            <button
              type="button"
              className="day"
              data-state={state}
              aria-pressed={day === date}
              aria-label={f.list(f.day(day), note)}
              onClick={() => onChoose(day)}
            >
              <span className="text-xs">{f.weekday(day)}</span>
              <span className="font-display text-xl leading-none">{f.dayNumber(day)}</span>
              {note ? (
                <span className="text-[0.6875rem] leading-none font-semibold">{note}</span>
              ) : (
                <span className="day-bar" aria-hidden="true">
                  <span style={{ inlineSize: `${Math.round(filled * 100)}%` }} />
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
