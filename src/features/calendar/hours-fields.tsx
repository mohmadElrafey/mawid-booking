'use client'

import { useState } from 'react'
import { addDays } from '@/domain/time'
import type { DayHours, WallRange } from '@/domain/types'
import { CloseIcon } from '@/features/shared/icons'
import { useLanguage } from '@/features/shared/language'
import { SelectField, steps } from './time-select'

const DAY = 1440
const LATEST_CLOSE = DAY + 360
const MAX_BREAKS = 2
const NEW_BREAK: WallRange = { from: 1080, to: 1110 }

/** Any week serves: the dates are only there to name the weekdays, Sunday first. */
const SUNDAY = '2026-01-04'
export const WEEK_DATES = Array.from({ length: 7 }, (_, index) => addDays(SUNDAY, index))

/** Half hours between two times of the day. Times after midnight say so. */
export function useTimeOptions() {
  const { t, f } = useLanguage()
  const label = (minutes: number) => f.wall(minutes) + (minutes >= DAY ? ` (${t.settings.nextDay})` : '')
  return (from: number, to: number, current: number) =>
    steps(from, to, 30, current).map((value) => ({ value, label: label(value) }))
}

type RangeProps = {
  range: WallRange
  fromLabel: string
  toLabel: string
  disabled?: boolean
  onChange: (range: WallRange) => void
}

export function RangeFields({ range, fromLabel, toLabel, disabled, onChange }: RangeProps) {
  const times = useTimeOptions()
  return (
    <>
      <SelectField
        label={fromLabel}
        value={range.from}
        disabled={disabled}
        options={times(360, 1410, range.from)}
        onChange={(value) => onChange({ ...range, from: Number(value) })}
      />
      <SelectField
        label={toLabel}
        value={range.to}
        disabled={disabled}
        options={times(390, LATEST_CLOSE, range.to)}
        onChange={(value) => onChange({ ...range, to: Number(value) })}
      />
    </>
  )
}

type BreakProps = { legend: string; breaks: WallRange[]; onChange: (breaks: WallRange[]) => void }

export function BreakFields({ legend, breaks, onChange }: BreakProps) {
  const { t } = useLanguage()
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-sm">{legend}</legend>
      {breaks.map((range, index) => (
        <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
          <RangeFields
            range={range}
            fromLabel={t.settings.breakFrom}
            toLabel={t.settings.breakTo}
            onChange={(next) => onChange(breaks.map((item, at) => (at === index ? next : item)))}
          />
          <button
            type="button"
            className="icon-button"
            aria-label={t.settings.removeBreak}
            onClick={() => onChange(breaks.filter((_, at) => at !== index))}
          >
            <CloseIcon />
          </button>
        </div>
      ))}
      {breaks.length < MAX_BREAKS && (
        <button type="button" className="button-quiet self-start" onClick={() => onChange([...breaks, NEW_BREAK])}>
          {t.settings.addBreak}
        </button>
      )}
    </fieldset>
  )
}

type WeekProps = { week: DayHours[]; firstDay: number; onChange: (week: DayHours[]) => void }

/** Opening hours, one weekday at a time. */
export function WeekFields({ week, firstDay, onChange }: WeekProps) {
  const { t, f } = useLanguage()
  const [day, setDay] = useState(firstDay)
  const hours = week[day]!
  const change = (patch: Partial<DayHours>) =>
    onChange(week.map((item, index) => (index === day ? { ...item, ...patch } : item)))

  return (
    <>
      <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label={t.settings.day}>
        {WEEK_DATES.map((date, index) => (
          <label key={date} className="chip px-0">
            <input type="radio" name="weekday" className="sr-only" checked={day === index} onChange={() => setDay(index)} />
            <span className="text-sm font-semibold">{f.weekday(date)}</span>
          </label>
        ))}
      </div>
      <label className="flex min-h-11 items-center gap-2.5">
        <input
          type="checkbox"
          className="size-5 accent-(--ink)"
          checked={!hours.closed}
          onChange={(event) => change({ closed: !event.target.checked })}
        />
        {t.settings.isOpen}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <RangeFields
          range={hours}
          fromLabel={t.settings.open}
          toLabel={t.settings.closes}
          disabled={hours.closed}
          onChange={({ from, to }) => change({ from, to })}
        />
      </div>
      {!hours.closed && (
        <BreakFields legend={t.settings.breaks} breaks={hours.breaks} onChange={(breaks) => change({ breaks })} />
      )}
      <button
        type="button"
        className="button-quiet self-start"
        onClick={() => onChange(week.map(() => structuredClone(hours)))}
      >
        {t.settings.applyAll}
      </button>
    </>
  )
}
