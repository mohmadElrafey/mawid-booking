'use client'

import type { ContentResource, ContentService } from '@/domain/content'
import type { WallRange } from '@/domain/types'
import { PitchShape } from '@/features/booking/pitch-shape'
import { BreakFields, RangeFields } from '@/features/calendar/hours-fields'
import { SelectField } from '@/features/calendar/time-select'
import { useLanguage } from '@/features/shared/language'
import { CONTENT_LIMITS, PITCH_SIZES } from '@/lib/limits'
import { CheckField, GroupIssue, NumberField, PairField, useAdminText } from './fields'

type Props = {
  resource: ContentResource
  services: ContentService[]
  /** Where a shift starts when it is first set. */
  usualHours: WallRange
  path: string
  onChange: (patch: Partial<ContentResource>) => void
}

/** A barber or a pitch. The rate and the size exist only for pitches. */
export function ResourceForm({ resource, services, usualHours, path, onChange }: Props) {
  const a = useAdminText()
  const { rate, size, shift } = resource
  return (
    <>
      <PairField
        path={`${path}.name`}
        labels={{ en: a.fields.nameEn, ar: a.fields.nameAr }}
        value={resource.name}
        max={CONTENT_LIMITS.resourceName}
        onChange={(name) => onChange({ name })}
      />
      <PairField
        path={`${path}.detail`}
        labels={{ en: a.fields.detailEn, ar: a.fields.detailAr }}
        value={resource.detail}
        max={CONTENT_LIMITS.detail}
        onChange={(detail) => onChange({ detail })}
      />
      {rate && (
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            path={`${path}.rate.base`}
            label={a.fields.base}
            value={rate.base}
            limits={CONTENT_LIMITS.price}
            onChange={(base) => onChange({ rate: { ...rate, base } })}
          />
          <NumberField
            path={`${path}.rate.peak`}
            label={a.fields.peak}
            value={rate.peak}
            limits={CONTENT_LIMITS.price}
            onChange={(peak) => onChange({ rate: { ...rate, peak } })}
          />
        </div>
      )}
      {size !== undefined && (
        <div className="flex items-end gap-3">
          <SelectField
            label={a.fields.size}
            value={size}
            options={PITCH_SIZES.map((value) => ({ value, label: String(value) }))}
            onChange={(value) => onChange({ size: Number(value) })}
          />
          <span className="pb-2">
            <PitchShape size={size} />
          </span>
        </div>
      )}
      <OffersField resource={resource} services={services} path={path} onChange={onChange} />
      <fieldset className="flex min-w-0 flex-col">
        <legend className="text-sm">{a.fields.shift}</legend>
        <CheckField
          label={a.fields.shiftAll}
          checked={!shift}
          onChange={(isWhole) => onChange({ shift: isWhole ? undefined : { from: usualHours.from, to: usualHours.to } })}
        />
        {shift && (
          <div className="grid grid-cols-2 gap-3">
            <RangeFields
              range={shift}
              fromLabel={a.fields.shiftFrom}
              toLabel={a.fields.shiftTo}
              onChange={(next) => onChange({ shift: next })}
            />
          </div>
        )}
        <GroupIssue path={`${path}.shift`} />
      </fieldset>
      <div className="flex flex-col gap-1">
        <BreakFields legend={a.fields.breaks} breaks={resource.breaks} onChange={(breaks) => onChange({ breaks })} />
        {resource.breaks.map((_, index) => (
          <GroupIssue key={index} path={`${path}.breaks.${index}`} />
        ))}
      </div>
    </>
  )
}

function OffersField({ resource, services, path, onChange }: Omit<Props, 'usualHours'>) {
  const { lang } = useLanguage()
  const a = useAdminText()
  const { serviceIds } = resource
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="text-sm">{a.fields.offers}</legend>
      <CheckField
        label={a.fields.offersAll}
        checked={!serviceIds}
        onChange={(isAll) => onChange({ serviceIds: isAll ? undefined : services.map(({ id }) => id) })}
      />
      {serviceIds && (
        <div className="flex flex-wrap gap-1.5">
          {services.map(({ id, name, hidden }) => (
            <label key={id} className="chip px-3">
              <input
                type="checkbox"
                className="sr-only"
                checked={serviceIds.includes(id)}
                onChange={(event) =>
                  onChange({
                    serviceIds: event.target.checked ? [...serviceIds, id] : serviceIds.filter((other) => other !== id),
                  })
                }
              />
              <span className="font-semibold">{name[lang].trim() || a.list.unnamed}</span>
              {hidden && <span className="chip-detail">{a.list.hidden}</span>}
            </label>
          ))}
        </div>
      )}
      <GroupIssue path={`${path}.serviceIds`} />
    </fieldset>
  )
}
