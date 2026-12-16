'use client'

import { useRef, type CSSProperties, type MouseEvent } from 'react'
import { bookedResource, calendarResources, findResource } from '@/domain/catalog'
import { resourceDay } from '@/domain/hours'
import { overlaps, subtract } from '@/domain/intervals'
import type { Gap } from '@/domain/totals'
import {
  MINUTE,
  type Business,
  type Entry,
  type Instant,
  type Interval,
  type LocalDate,
  type Settings,
} from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import { dayStyle, hoursOf, place } from '@/features/shared/layout'
import { EntryBlock } from './entry-block'
import { PitchMarkings } from './pitch-markings'
import { SNAP_MIN, useDrag } from './use-drag'
import type { Placement } from './use-owner'

/** Hour labels this close to the current time give way to it. */
const NOW_CLEARANCE = 18 * MINUTE

type Props = {
  business: Business
  settings: Settings
  date: LocalDate
  frame: Interval
  entries: Entry[]
  gaps: Gap[] | null
  now: Instant
  arrivingId: string | null
  freshId: string | null
  onMove: (entry: Entry, to: Placement) => void
  onOpen: (entry: Entry) => void
  onAddAt: (at: { resourceId: string; start: Instant }) => void
}

/** The day, one column per person or pitch, with every minute drawn at the same scale. */
export function Calendar(props: Props) {
  const { business, settings, date, frame, entries, gaps, now, arrivingId, freshId, onMove, onOpen, onAddAt } = props
  const { lang, t, f } = useLanguage()
  const body = useRef<HTMLDivElement>(null)
  const visible = entries.filter(
    (entry) => entry.business === business.id && entry.status !== 'cancelled' && overlaps(entry, frame),
  )
  const resources = calendarResources(business, visible)
  const drag = useDrag({ body, frame, resources, onCommit: onMove })
  const order = new Map(resources.map(({ id }, index) => [id, index]))
  const shown = visible.sort((a, b) => order.get(a.resourceId)! - order.get(b.resourceId)! || a.start - b.start)
  const isToday = now > frame.start && now < frame.end
  const keyDraft = drag.draft?.by === 'keyboard' ? drag.draft : null

  function addAt(event: MouseEvent<HTMLDivElement>, resourceId: string) {
    const box = event.currentTarget.getBoundingClientRect()
    const minutes = ((event.clientY - box.top) / box.height) * ((frame.end - frame.start) / MINUTE)
    onAddAt({ resourceId, start: frame.start + Math.floor(minutes / SNAP_MIN) * SNAP_MIN * MINUTE })
  }

  return (
    <section
      className="calendar"
      aria-label={t.owner.calendar(f.day(date))}
      style={{ ...dayStyle(frame), '--columns': resources.length } as CSSProperties}
    >
      <div className="calendar-corner" aria-hidden="true" />
      <ul className="calendar-heads">
        {resources.map((resource) => (
          <li key={resource.id} title={resource.name[lang]}>
            <span className="calendar-head-name font-display">{resource.name[lang]}</span>
            <span className="calendar-head-detail">
              {findResource(business, resource.id) ? resource.detail[lang] : t.owner.former}
            </span>
          </li>
        ))}
      </ul>

      <ol className="calendar-hours" aria-hidden="true">
        {hoursOf(frame)
          .filter((hour) => !isToday || Math.abs(hour - now) > NOW_CLEARANCE)
          .map((hour) => (
            <li key={hour} style={place(frame, { start: hour, end: hour })}>
              {f.hour(hour)}
            </li>
          ))}
        {isToday && (
          <li data-now style={place(frame, { start: now, end: now })}>
            <span>{f.time(now)}</span>
          </li>
        )}
      </ol>

      <div className="calendar-body" ref={body}>
        {resources.map((resource) => {
          const isOffered = findResource(business, resource.id) !== undefined
          const day = isOffered ? resourceDay(business, settings, resource, date) : null
          const isShut = (part: Interval) => !day?.breaks.some((range) => overlaps(range, part))
          return (
            <div key={resource.id} className="calendar-column" onClick={isOffered ? (event) => addAt(event, resource.id) : undefined}>
              {business.id === 'pitch' && <PitchMarkings />}
              {subtract(frame, day?.working ?? []).map((part) => (
                <div
                  key={part.start}
                  className="calendar-off"
                  data-shut={isShut(part) || undefined}
                  style={place(frame, part)}
                >
                  {!isShut(part) && t.owner.break}
                </div>
              ))}
              {gaps
                ?.filter((gap) => gap.resourceId === resource.id)
                .map((gap) => (
                  <div key={gap.start} className="calendar-gap" style={place(frame, gap)}>
                    {t.owner.gap(f.duration(Math.floor((gap.end - gap.start) / MINUTE)))}
                  </div>
                ))}
            </div>
          )
        })}
        <ul className="contents" aria-label={t.owner.calendar(f.day(date))}>
          {shown.map((entry) => (
            <EntryBlock
              key={entry.id}
              business={business}
              resources={resources}
              entry={entry}
              frame={frame}
              drag={drag}
              isArriving={entry.id === arrivingId}
              isFresh={entry.id === freshId}
              onOpen={() => onOpen(entry)}
            />
          ))}
        </ul>
        {isToday && (
          <div className="now-line" style={place(frame, { start: now, end: now })}>
            <span className="sr-only">{`${t.owner.now} ${f.time(now)}`}</span>
          </div>
        )}
      </div>
      <p id="calendar-keys" className="sr-only">
        {t.owner.keyHelp}
      </p>
      <p className="sr-only" aria-live="assertive">
        {keyDraft &&
          t.owner.keyDraft(
            f.range(keyDraft.start, keyDraft.end),
            bookedResource(business, keyDraft.resourceId).name[lang],
          )}
      </p>
    </section>
  )
}
