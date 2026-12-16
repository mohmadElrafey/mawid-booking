'use client'

import type { BusinessContent } from '@/domain/content'
import type { BusinessId } from '@/domain/types'
import { RangeFields } from '@/features/calendar/hours-fields'
import { SelectField, steps } from '@/features/calendar/time-select'
import { useLanguage } from '@/features/shared/language'
import { CONTENT_LIMITS } from '@/lib/limits'
import { CheckField, GroupIssue, useAdminText } from './fields'

const MIN_NOTICE = [0, 15, 30, 60, 120, 180, 360, 720, 1440]
const CHANGE_NOTICE = [0, 30, 60, 120, 180, 360, 720, 1440, 2880]
const EVENING = { from: 19 * 60, to: 24 * 60 }

type Props = {
  businessId: BusinessId
  content: BusinessContent
  onChange: (patch: Partial<BusinessContent>) => void
}

export function RulesSection({ businessId, content, onChange }: Props) {
  const { t, f } = useLanguage()
  const a = useAdminText()
  const { rules, defaults, peak } = content
  const { min, max } = CONTENT_LIMITS.horizonDays

  const durations = (values: number[], current: number, none: string) =>
    [...new Set([...values, current])]
      .sort((one, other) => one - other)
      .map((value) => ({ value, label: value === 0 ? none : f.duration(value) }))
  const changeRule = (patch: Partial<typeof rules>) => onChange({ rules: { ...rules, ...patch } })

  return (
    <section className="admin-section">
      <h2 className="font-display text-2xl">{a.sections.rules}</h2>
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <SelectField
          label={a.fields.minNotice}
          value={rules.minNoticeMin}
          options={durations(MIN_NOTICE, rules.minNoticeMin, a.fields.none)}
          onChange={(value) => changeRule({ minNoticeMin: Number(value) })}
        />
        <SelectField
          label={a.fields.changeNotice}
          value={rules.changeNoticeMin}
          options={durations(CHANGE_NOTICE, rules.changeNoticeMin, a.fields.none)}
          onChange={(value) => changeRule({ changeNoticeMin: Number(value) })}
        />
        <SelectField
          label={a.fields.horizon}
          value={rules.horizonDays}
          options={steps(min, max, 1).map((value) => ({ value, label: f.number(value) }))}
          onChange={(value) => changeRule({ horizonDays: Number(value) })}
        />
        <SelectField
          label={a.fields.buffer}
          value={defaults.bufferMin}
          options={durations(steps(0, 30, 5), defaults.bufferMin, t.settings.noBuffer)}
          onChange={(value) => onChange({ defaults: { ...defaults, bufferMin: Number(value) } })}
        />
      </div>
      <p className="text-sm text-(--soft)">{a.fields.bufferHint}</p>
      {businessId === 'pitch' && (
        <div>
          <CheckField
            label={a.fields.hasPeak}
            checked={peak !== undefined}
            onChange={(hasPeak) => onChange({ peak: hasPeak ? EVENING : undefined })}
          />
          {peak && (
            <div className="grid grid-cols-2 gap-3">
              <RangeFields
                range={peak}
                fromLabel={a.fields.peakFrom}
                toLabel={a.fields.peakTo}
                onChange={(next) => onChange({ peak: next })}
              />
            </div>
          )}
          <GroupIssue path={`${businessId}.peak`} />
        </div>
      )}
    </section>
  )
}
