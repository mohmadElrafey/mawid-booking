'use client'

import { openWindow } from '@/domain/hours'
import type { Business, Interval } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import type { Receipt } from '@/server/bookings'
import { BookedPanel } from './booked-panel'
import { Choices } from './choices'
import { ConfirmPanel } from './confirm-panel'
import { DayStrip } from './day-strip'
import { RaceButton } from './race-button'
import { RacePanel } from './race-panel'
import { TimeRail } from './time-rail'
import type { Booking } from './use-booking'
import type { Race, RaceTarget } from './use-race'
import type { WaitingPlace } from './use-waiting'
import { JoinWaiting, WaitingStatus } from './waiting-panel'

type Props = {
  business: Business
  booking: Booking
  waiting: WaitingPlace
  frame: Interval
  onSubmit: () => void
  onAccepted: (receipt: Receipt) => void
  /** Only in the demo, where the owner's side is on the same page. */
  demo?: { race: Race; onRace: (target: RaceTarget) => void; onRaceAgain: (() => void) | null; onSeeOwner: () => void }
}

/** The customer's pieces, placed by the grid of the stage around them. */
export function CustomerSide({ business, booking, waiting, frame, onSubmit, onAccepted, demo }: Props) {
  const { lang, t, f } = useLanguage()
  const { week, date, selection, starts, receipt } = booking
  const open = openWindow(business, week.settings, date)
  const day = week.days.find((item) => item.date === date)
  const isRacing = Boolean(demo?.race.target)
  const isWaiting = waiting.mine !== null && waiting.mine.status !== 'accepted'

  return (
    <>
      <div className="area-choices flex flex-col gap-3" data-side="customer">
        {isRacing && demo ? (
          <RacePanel business={business} race={demo.race} onAgain={demo.onRaceAgain} />
        ) : (
          <>
            <div>
              {demo && <p className="side-title">{t.sides.customer}</p>}
              <p className="shop-name font-display">{business.name[lang]}</p>
              <p className="text-sm text-(--soft)">{business.tagline[lang]}</p>
            </div>
            <Choices
              business={business}
              selection={selection}
              onService={booking.chooseService}
              onResource={booking.chooseResource}
            />
          </>
        )}
      </div>

      <div className="area-days">
        <DayStrip days={week.days} date={date} onChoose={booking.chooseDate} />
      </div>

      <div className="area-rail" data-side="customer">
        <h2 className="rail-head font-semibold">{t.booking.timesFor(f.weekdayLong(date))}</h2>
        {open ? (
          <TimeRail
            business={business}
            frame={frame}
            starts={starts}
            dayEnd={open.end}
            picked={receipt ? null : booking.picked}
            label={t.booking.timesFor(f.day(date))}
            onPick={booking.pick}
          />
        ) : (
          <p className="py-6">
            <span className="block font-display text-xl">{t.booking.closedOn(f.weekdayLong(date))}</span>
            {t.booking.closedHint}
          </p>
        )}
      </div>

      {!isRacing && (
        <div className="area-confirm flex flex-col gap-3" data-side="customer">
          <div role="status" className="empty:hidden">
            {booking.isChoiceGone && <p className="problem">{t.booking.choiceGone}</p>}
          </div>
          {isWaiting && (
            <WaitingStatus business={business} waiting={waiting} showTip={Boolean(demo)} onAccepted={onAccepted} />
          )}
          {receipt ? (
            <BookedPanel
              business={business}
              receipt={receipt}
              onAnother={booking.startOver}
              onSeeOwner={demo?.onSeeOwner}
            />
          ) : day?.state === 'full' ? (
            !isWaiting && (
              <JoinWaiting
                waiting={waiting}
                selection={selection}
                date={date}
                name={booking.name}
                onName={booking.setName}
              />
            )
          ) : (
            day?.state === 'open' && <ConfirmPanel booking={booking} onSubmit={onSubmit} />
          )}
        </div>
      )}

      {demo && !isRacing && day?.state === 'open' && (
        <div className="area-race" data-side="customer">
          <RaceButton booking={booking} onRace={demo.onRace} />
        </div>
      )}
    </>
  )
}
