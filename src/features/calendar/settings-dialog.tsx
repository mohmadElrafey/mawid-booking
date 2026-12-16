'use client'

import { useState, type FormEvent } from 'react'
import { weekday } from '@/domain/time'
import type { DayHours, LocalDate, Settings } from '@/domain/types'
import { Dialog } from '@/features/shared/dialog'
import { useLanguage } from '@/features/shared/language'
import { WeekFields } from './hours-fields'
import { SelectField, steps } from './time-select'
import type { Owner } from './use-owner'

type Props = { settings: Settings; date: LocalDate; owner: Owner; onClose: () => void }

const DAY = 1440

const isValid = ({ closed, from, to, breaks }: DayHours) =>
  closed || (to > from && to - from <= DAY && breaks.every((range) => range.to > range.from))

export function SettingsDialog({ settings, date, owner, onClose }: Props) {
  const { t, f } = useLanguage()
  const [week, setWeek] = useState(settings.week)
  const [bufferMin, setBufferMin] = useState(settings.bufferMin)
  const [problem, setProblem] = useState<string | null>(null)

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
        <WeekFields
          week={week}
          firstDay={weekday(date)}
          onChange={(next) => {
            setProblem(null)
            setWeek(next)
          }}
        />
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
