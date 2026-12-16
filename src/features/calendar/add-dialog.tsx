'use client'

import { useId, useState, type FormEvent } from 'react'
import { offers } from '@/domain/catalog'
import { MINUTE, type Business, type Instant, type Interval } from '@/domain/types'
import { Dialog } from '@/features/shared/dialog'
import { useLanguage } from '@/features/shared/language'
import { newClientKey } from '@/lib/api'
import { NAME_MAX, NOTE_MAX } from '@/lib/limits'
import { SelectField, steps } from './time-select'
import type { Owner } from './use-owner'

type Props = {
  business: Business
  frame: Interval
  at: { resourceId: string; start: Instant }
  owner: Owner
  onClose: () => void
}

/** A walk-in or a phone booking, or time that should not be sold. */
export function AddDialog({ business, frame, at, owner, onClose }: Props) {
  const { lang, t, f } = useLanguage()
  const textId = useId()
  const [kind, setKind] = useState<'booking' | 'block'>('booking')
  const [resourceId, setResourceId] = useState(at.resourceId)
  const [start, setStart] = useState(at.start)
  const [serviceId, setServiceId] = useState(business.services[0]!.id)
  const [minutes, setMinutes] = useState(60)
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [isSending, setSending] = useState(false)
  const [clientKey] = useState(newClientKey)

  // The list can change while this form is open.
  const resource = business.resources.find(({ id }) => id === resourceId) ?? business.resources[0]!
  const services = business.services.filter(({ id }) => offers(resource, id))
  const service = services.find(({ id }) => id === serviceId) ?? services[0]!

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (isSending) return
    if (kind === 'booking' && text.trim() === '') {
      setProblem(t.booking.nameMissing)
      return
    }
    setSending(true)
    const shared = { business: business.id, resourceId: resource.id, start, clientKey }
    const failure = await owner.add(
      kind === 'booking'
        ? { kind, ...shared, serviceId: service.id, name: text }
        : { kind, ...shared, durationMin: minutes, note: text },
    )
    setSending(false)
    if (failure) setProblem(failure)
    else onClose()
  }

  return (
    <Dialog title={t.add.title} onClose={onClose}>
      <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={t.add.title}>
          {(['booking', 'block'] as const).map((option) => (
            <label key={option} className="chip">
              <input
                type="radio"
                name="kind"
                className="sr-only"
                checked={kind === option}
                onChange={() => {
                  setKind(option)
                  setProblem(null)
                }}
              />
              <span className="font-semibold">{option === 'booking' ? t.add.walkIn : t.add.block}</span>
            </label>
          ))}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={textId} className="text-sm">
            {kind === 'booking' ? t.booking.name : t.add.note}
          </label>
          <input
            id={textId}
            className="input"
            value={text}
            maxLength={kind === 'booking' ? NAME_MAX : NOTE_MAX}
            placeholder={kind === 'booking' ? t.booking.namePlaceholder : t.add.notePlaceholder}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <SelectField
            label={t.entry.column[business.id]}
            value={resource.id}
            options={business.resources.map(({ id, name }) => ({ value: id, label: name[lang] }))}
            onChange={setResourceId}
          />
          <SelectField
            label={t.entry.start}
            value={start}
            options={steps(frame.start, frame.end - 15 * MINUTE, 15 * MINUTE, at.start).map((value) => ({
              value,
              label: f.time(value),
            }))}
            onChange={(value) => setStart(Number(value))}
          />
          <div className="col-span-2">
            {kind === 'booking' ? (
              <SelectField
                label={business.id === 'pitch' ? t.booking.length : t.booking.service}
                value={service.id}
                options={services.map(({ id, name, durationMin }) => ({
                  value: id,
                  label: business.id === 'pitch' ? name[lang] : f.list(name[lang], f.duration(durationMin)),
                }))}
                onChange={setServiceId}
              />
            ) : (
              <SelectField
                label={t.entry.length}
                value={minutes}
                options={steps(15, 300, 15).map((value) => ({ value, label: f.duration(value) }))}
                onChange={(value) => setMinutes(Number(value))}
              />
            )}
          </div>
        </div>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <button type="submit" className="button self-start" aria-busy={isSending}>
          {kind === 'booking' ? t.add.submitWalkIn : t.add.submitBlock}
        </button>
      </form>
    </Dialog>
  )
}
