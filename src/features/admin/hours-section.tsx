'use client'

import type { BusinessContent } from '@/domain/content'
import { WEEK_DATES, WeekFields } from '@/features/calendar/hours-fields'
import { useLanguage } from '@/features/shared/language'
import { GroupIssue, useAdminText } from './fields'

type Props = {
  path: string
  week: BusinessContent['defaults']['week']
  onChange: (week: BusinessContent['defaults']['week']) => void
}

export function HoursSection({ path, week, onChange }: Props) {
  const { t, f } = useLanguage()
  const a = useAdminText()
  return (
    <section className="admin-section">
      <div>
        <h2 className="font-display text-2xl">{a.sections.hours}</h2>
        <p className="text-sm text-(--soft)">{a.sections.hoursHint}</p>
      </div>
      <dl className="admin-week">
        {week.map((day, index) => (
          <div key={WEEK_DATES[index]}>
            <dt>{f.weekdayLong(WEEK_DATES[index]!)}</dt>
            <dd>
              {day.closed ? t.closed : `${f.wall(day.from)} – ${f.wall(day.to)}`}
              {!day.closed &&
                day.breaks.map(({ from, to }) => (
                  <span key={from} className="ms-2">{`${t.owner.break} ${f.wall(from)} – ${f.wall(to)}`}</span>
                ))}
            </dd>
          </div>
        ))}
      </dl>
      <WeekFields week={week} firstDay={0} onChange={onChange} />
      <GroupIssue path={path} />
      {week.map((day, index) => {
        const name = f.weekdayLong(WEEK_DATES[index]!)
        return (
          <div key={name} className="contents">
            <GroupIssue path={`${path}.${index}`} prefix={name} />
            {day.breaks.map((_, at) => (
              <GroupIssue key={at} path={`${path}.${index}.breaks.${at}`} prefix={name} />
            ))}
          </div>
        )
      })}
    </section>
  )
}
