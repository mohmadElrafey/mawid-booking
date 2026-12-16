'use client'

import { candidates, type Selection } from '@/domain/availability'
import { findResource, offers } from '@/domain/catalog'
import { ANY, type Business, type Resource } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import { PitchShape } from './pitch-shape'

type Props = {
  business: Business
  selection: Selection
  onService: (id: string) => void
  onResource: (id: string) => void
}

/** Both businesses choose a service and a resource. Only the order and the wording differ. */
export function Choices(props: Props) {
  return props.business.id === 'pitch' ? <PitchChoices {...props} /> : <BarberChoices {...props} />
}

function BarberChoices({ business, selection, onService, onResource }: Props) {
  const { lang, t, f } = useLanguage()
  const longest = Math.max(...business.services.map(({ durationMin }) => durationMin))
  const people = candidates(business, { ...selection, resourceId: ANY })
  return (
    <>
      <fieldset className="field">
        <legend>{t.booking.service}</legend>
        {business.services.map((service) => (
          <label key={service.id} className="option">
            <input
              type="radio"
              name="service"
              className="sr-only"
              checked={service.id === selection.serviceId}
              onChange={() => onService(service.id)}
            />
            <span className="grow font-semibold">{service.name[lang]}</span>
            <span className="option-detail">{f.duration(service.durationMin)}</span>
            <span className="w-18 text-end tabular-nums">{f.money(service.price ?? 0)}</span>
            <span
              className="option-length"
              aria-hidden="true"
              style={{ inlineSize: `${(service.durationMin / longest) * 100}%` }}
            />
          </label>
        ))}
      </fieldset>
      <fieldset className="field">
        <legend>{t.booking.person}</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {[{ id: ANY, name: t.anyone, detail: t.anyoneDetail }, ...people.map(toOption)].map(({ id, name, detail }) => (
            <label key={id} className="chip">
              <input
                type="radio"
                name="person"
                className="sr-only"
                checked={id === selection.resourceId}
                onChange={() => onResource(id)}
              />
              <span className="font-semibold">{name}</span>
              <span className="chip-detail">{detail}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  )

  function toOption({ id, name, detail }: Resource) {
    return { id, name: name[lang], detail: detail[lang] }
  }
}

function PitchChoices({ business, selection, onService, onResource }: Props) {
  const { lang, t, f } = useLanguage()
  const chosen = findResource(business, selection.resourceId)
  const lengths = business.services.filter(({ id }) => !chosen || offers(chosen, id))
  return (
    <>
      <fieldset className="field">
        <legend>{t.booking.pitch}</legend>
        {business.resources.map((pitch) => (
          <label key={pitch.id} className="option">
            <input
              type="radio"
              name="pitch"
              className="sr-only"
              checked={pitch.id === selection.resourceId}
              onChange={() => onResource(pitch.id)}
            />
            <PitchShape size={pitch.size ?? 5} />
            <span className="min-w-0 grow leading-tight">
              <span className="font-semibold">{pitch.name[lang]}</span>{' '}
              <span className="option-detail inline-block">{pitch.detail[lang]}</span>
            </span>
            <span className="text-end text-sm whitespace-nowrap">{t.booking.perHour(f.money(pitch.rate?.base ?? 0))}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="field">
        <legend>{t.booking.length}</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {lengths.map((service) => (
            <label key={service.id} className="chip">
              <input
                type="radio"
                name="length"
                className="sr-only"
                checked={service.id === selection.serviceId}
                onChange={() => onService(service.id)}
              />
              <span className="font-semibold">{service.name[lang]}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  )
}
