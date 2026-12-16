'use client'

import type { ContentService } from '@/domain/content'
import { CONTENT_LIMITS } from '@/lib/limits'
import { NumberField, PairField, useAdminText } from './fields'

type Props = { service: ContentService; path: string; onChange: (patch: Partial<ContentService>) => void }

/** Only the barbershop has a price here. A pitch is paid by the hour. */
export function ServiceForm({ service, path, onChange }: Props) {
  const a = useAdminText()
  return (
    <>
      <PairField
        path={`${path}.name`}
        labels={{ en: a.fields.nameEn, ar: a.fields.nameAr }}
        value={service.name}
        max={CONTENT_LIMITS.serviceName}
        onChange={(name) => onChange({ name })}
      />
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          path={`${path}.durationMin`}
          label={a.fields.duration}
          value={service.durationMin}
          limits={CONTENT_LIMITS.duration}
          onChange={(durationMin) => onChange({ durationMin })}
        />
        {service.price !== undefined && (
          <NumberField
            path={`${path}.price`}
            label={a.fields.price}
            value={service.price}
            limits={CONTENT_LIMITS.price}
            onChange={(price) => onChange({ price })}
          />
        )}
      </div>
    </>
  )
}
