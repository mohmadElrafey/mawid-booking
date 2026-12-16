'use client'

import { useState, type FormEvent } from 'react'
import { addDays, weekday } from '@/domain/time'
import type { DayHours, LocalDate, Settings } from '@/domain/types'
import { Dialog } from '@/features/shared/dialog'
import { CloseIcon } from '@/features/shared/icons'
import { useLanguage } from '@/features/shared/language'
import { SelectField, steps } from './time-select'
import type { Owner } from './use-owner'

type Props = { settings: Settings; date: LocalDate; owner: Owner; onClose: () => void }

const DAY = 1440
const LATEST_CLOSE = DAY + 360
const MAX_BREAKS = 2

const isValid = ({ closed, from, to, breaks }: DayHours) =>
  closed || (to > from && to - from <= DAY && breaks.every((range) => range.to > range.from))

export function SettingsDialog({ settings, date, owner, onClose }: Props) {
  const { t, f } = useLanguage()
  const [week, setWeek] = useState(settings.week)
  const [bufferMin, setBufferMin] = useState(settings.bufferMin)
  const [day, setDay] = useState(weekday(date))
  const [problem, setProblem] = useState<string | null>(null)
  const hours = week[day]!
  const week7 = Array.from({ length: 7 }, (_, index) => addDays(date, index - weekday(date)))

  const change = (patch: Partial<DayHours>) => {
    setProblem(null)
    setWeek(week.map((item, index) => (index === day ? { ...item, ...patch } : item)))
  }
  const changeBreak = (index: number, patch: { from?: number; to?: number }) =>
    change({ breaks: hours.breaks.map((range, at) => (at === index ? { ...range, ...patch } : range)) })
  const label = (minutes: number) => f.wall(minutes) + (minutes >= DAY ? ` (${t.settings.nextDay})` : '')
  const times = (from: number, to: number, current: number) =>
    steps(from, to, 30, current).map((value) => ({ value, label: label(value) }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!week.every(isValid)) {
      setProblem(t.settings.invalid)
      return
    }
    const failure = await owner.saveSettings({ week, bufferMin })
    if (failure) setProblem(failure)
    else onClose()
  }

  return (
    <Dialog title={t.settings.title} onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label={t.settings.day}>
          {week7.map((item, index) => (
            <label key={item} className="chip px-0">
              <input type="radio" name="weekday" className="sr-only" checked={day === index} onChange={() => setDay(index)} />
              <span className="text-sm font-semibold">{f.weekday(item)}</span>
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
          <SelectField
            label={t.settings.open}
            value={hours.from}
            disabled={hours.closed}
            options={times(360, 1380, hours.from)}
            onChange={(value) => change({ from: Number(value) })}
          />
          <SelectField
            label={t.settings.closes}
            value={hours.to}
            disabled={hours.closed}
            options={times(480, LATEST_CLOSE, hours.to)}
            onChange={(value) => change({ to: Number(value) })}
          />
        </div>
        {!hours.closed && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm">{t.settings.breaks}</legend>
            {hours.breaks.map((range, index) => (
              <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <SelectField
                  label={t.settings.breakFrom}
                  value={range.from}
                  options={times(360, 1410, range.from)}
                  onChange={(value) => changeBreak(index, { from: Number(value) })}
                />
                <SelectField
                  label={t.settings.breakTo}
                  value={range.to}
                  options={times(390, LATEST_CLOSE, range.to)}
                  onChange={(value) => changeBreak(index, { to: Number(value) })}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t.settings.removeBreak}
                  onClick={() => change({ breaks: hours.breaks.filter((_, at) => at !== index) })}
                >
                  <CloseIcon />
                </button>
              </div>
            ))}
            {hours.breaks.length < MAX_BREAKS && (
              <button
                type="button"
                className="button-quiet self-start"
                onClick={() => change({ breaks: [...hours.breaks, { from: 1080, to: 1110 }] })}
              >
                {t.settings.addBreak}
              </button>
            )}
          </fieldset>
        )}
        <button
          type="button"
          className="button-quiet self-start"
          onClick={() => setWeek(week.map(() => structuredClone(hours)))}
        >
          {t.settings.applyAll}
        </button>
        <div className="border-t border-(--line) pt-4">
          <SelectField
            label={t.settings.buffer}
            value={bufferMin}
            options={steps(0, 30, 5, bufferMin).map((value) => ({
              value,
              label: value === 0 ? t.settings.noBuffer : f.duration(value),
            }))}
            onChange={(value) => setBufferMin(Number(value))}
          />
          <p className="mt-1.5 text-sm text-(--soft)">{t.settings.bufferHint}</p>
        </div>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <button type="submit" className="button self-start">
          {t.settings.save}
        </button>
      </form>
    </Dialog>
  )
}
