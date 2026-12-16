'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { dayFrame, upcomingFrame } from '@/domain/frame'
import type { Business, Instant } from '@/domain/types'
import { CustomerSide } from '@/features/booking/customer-side'
import { useBooking } from '@/features/booking/use-booking'
import { useRace, type RaceTarget } from '@/features/booking/use-race'
import { useWaiting } from '@/features/booking/use-waiting'
import { Calendar } from '@/features/calendar/calendar'
import { NoticeBar } from '@/features/calendar/notice-bar'
import { OwnerDialogs } from '@/features/calendar/owner-dialogs'
import { TotalsBar } from '@/features/calendar/totals-bar'
import { useOwnerDay } from '@/features/calendar/use-owner-day'
import { useLanguage } from '@/features/shared/language'
import type { Sandbox } from '@/features/shared/use-sandbox'
import { dayStyle } from '@/features/shared/layout'
import { useWide } from '@/features/shared/use-wide'
import { flyTo } from './fly'

type Props = {
  business: Business
  sandbox: Sandbox
  now: Instant
  side: 'customer' | 'owner'
  onSide: (side: 'customer' | 'owner') => void
}

type Arrival = { id: string; from: DOMRect | null }

const DEMO_NAME = { en: 'Nour Adel', ar: 'نور عادل' }

const entryElement = (id: string) => document.querySelector<HTMLElement>(`[data-entry="${CSS.escape(id)}"]`)

/** The customer's times and the owner's calendar on one time axis and one day. */
export function Pair({ business, sandbox, now, side, onSide }: Props) {
  const { lang, t } = useLanguage()
  const isWide = useWide()
  const stage = useRef<HTMLDivElement>(null)
  const booking = useBooking(sandbox, business, now, { name: DEMO_NAME[lang], suggestTime: true })
  const waiting = useWaiting(sandbox, business.id)
  const race = useRace(sandbox)
  const { date, week } = booking
  const frame = dayFrame(business, week.settings, date, sandbox.view.entries)
  const day = useOwnerDay(sandbox, business, date, frame, now)
  const [arrival, setArrival] = useState<Arrival | null>(null)
  const [freshId, setFreshId] = useState<string | null>(null)

  useLayoutEffect(() => {
    if (!arrival) return
    let isCurrent = true
    const target = entryElement(arrival.id)
    const crossing =
      target && arrival.from && stage.current ? flyTo(target, arrival.from, stage.current) : Promise.resolve()
    void crossing.then(() => {
      if (!isCurrent) return
      setArrival(null)
      setFreshId(arrival.id)
    })
    return () => {
      isCurrent = false
    }
  }, [arrival])

  async function book() {
    const from = document.querySelector('[data-picked]')?.getBoundingClientRect() ?? null
    const receipt = await booking.submit()
    if (receipt) setArrival({ id: receipt.entry.id, from })
  }

  async function runRace(target: RaceTarget) {
    const winner = await race.run(target, t.race.person)
    if (winner) setFreshId(winner)
  }

  function closeRace() {
    race.close()
    booking.startOver()
  }

  /** The next free start after the one just raced for, on the same day and resource. */
  const nextTarget = (() => {
    const { target } = race
    const next = target && booking.starts.find((option) => option.start > target.start && option.free.length > 0)
    if (!target || !next) return null
    const resourceId = next.free.includes(target.resourceId) ? target.resourceId : next.free[0]!
    return { ...target, resourceId, start: next.start, end: next.end }
  })()

  function seeOwner() {
    onSide('owner')
    const id = booking.receipt?.entry.id
    if (!id) return
    setFreshId(null)
    requestAnimationFrame(() => {
      entryElement(id)?.scrollIntoView({ block: 'center', inline: 'center' })
      setFreshId(id)
    })
  }

  return (
    <div
      ref={stage}
      className="stage is-pair"
      style={dayStyle(frame)}
      data-view={side} data-crossing={arrival ? '' : undefined}>
      <CustomerSide
        business={business}
        booking={booking}
        waiting={waiting}
        frame={isWide ? frame : upcomingFrame(frame, now)}
        onSubmit={() => void book()}
        onAccepted={(receipt) => {
          booking.showReceipt(receipt)
          setFreshId(receipt.entry.id)
        }}
        demo={{
          race: { ...race, close: closeRace },
          onRace: (target) => void runRace(target),
          onRaceAgain: nextTarget ? () => void runRace(nextTarget) : null,
          onSeeOwner: seeOwner,
        }}
      />
      <div className="area-totals" data-side="owner">
        <p className="side-title max-lg:hidden">{t.sides.owner}</p>
        <TotalsBar
          totals={day.totals}
          waitingCount={day.waitingCount}
          showsGaps={day.showsGaps}
          onToggleGaps={day.toggleGaps}
          onAdd={() => day.openAdd()}
          onSettings={day.openSettings}
        />
      </div>
      <div className="area-calendar" data-side="owner">
        <Calendar
          business={business}
          settings={day.settings}
          date={date}
          frame={frame}
          entries={sandbox.view.entries}
          gaps={day.showsGaps ? day.totals.gaps : null}
          now={now}
          arrivingId={arrival?.id ?? null}
          freshId={freshId}
          onMove={(entry, to) => void day.owner.move(entry, to)}
          onOpen={day.openEntry}
          onAddAt={day.openAdd}
        />
        <NoticeBar owner={day.owner} />
      </div>
      <OwnerDialogs day={day} sandbox={sandbox} business={business} date={date} frame={frame} now={now} />
    </div>
  )
}
