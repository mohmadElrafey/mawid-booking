'use client'

import { useState } from 'react'
import { summariseDay, busyFrom } from '@/domain/availability'
import { BUSINESSES } from '@/domain/catalog'
import { dayFrame } from '@/domain/frame'
import { bookableDates, openWindow } from '@/domain/hours'
import type { BusinessId } from '@/domain/types'
import { DayStrip } from '@/features/booking/day-strip'
import { initialSelection } from '@/features/booking/use-booking'
import { ConnectionBar } from '@/features/shared/connection-bar'
import { Header } from '@/features/shared/header'
import { useLanguage } from '@/features/shared/language'
import { dayStyle } from '@/features/shared/layout'
import { useNow } from '@/features/shared/use-now'
import { useSandbox } from '@/features/shared/use-sandbox'
import type { SandboxView } from '@/server/views'
import { Calendar } from './calendar'
import { NoticeBar } from './notice-bar'
import { OwnerDialogs } from './owner-dialogs'
import { TotalsBar } from './totals-bar'
import { useOwnerDay } from './use-owner-day'

/** The owner's calendar on its own. */
export function OwnerPage({ initial, businessId }: { initial: SandboxView; businessId: BusinessId }) {
  const { lang, t, f } = useLanguage()
  const business = BUSINESSES[businessId]
  const sandbox = useSandbox(initial, 'owner')
  const now = useNow(sandbox.view.now)
  const { entries, settings: all } = sandbox.view
  const settings = all[businessId]
  const context = { business, settings, now }
  const busy = busyFrom(entries, businessId)
  const days = bookableDates(business, settings, now).map((day) =>
    summariseDay(context, initialSelection(business), day, busy),
  )
  // Today, or the next day with any work in it when today is closed or over.
  const [chosenDate, setDate] = useState(
    () =>
      days.find(({ date, state }) => state !== 'closed' && (openWindow(business, settings, date)?.end ?? 0) > now)?.date ??
      days[0]!.date,
  )
  const date = days.some((day) => day.date === chosenDate) ? chosenDate : days[0]!.date
  const frame = dayFrame(business, settings, date, entries)
  const day = useOwnerDay(sandbox, business, date, frame, now)

  return (
    <div className="app" data-theme={businessId}>
      <Header>
        <h1 className="text-lg">{f.list(business.name[lang], f.day(date))}</h1>
      </Header>
      <ConnectionBar connection={sandbox.connection} />
      <main className="flex flex-1 flex-col">
        <div className="stage is-owner" style={dayStyle(frame)} data-view="owner">
          <div className="area-days">
            <DayStrip days={days} date={date} onChoose={setDate} />
          </div>
          <div className="area-totals self-center">
            <TotalsBar
              totals={day.totals}
              waitingCount={day.waitingCount}
              showsGaps={day.showsGaps}
              onToggleGaps={day.toggleGaps}
              onAdd={() => day.openAdd()}
              onSettings={day.openSettings}
            />
          </div>
          <div className="area-calendar">
            <Calendar
              business={business}
              settings={settings}
              date={date}
              frame={frame}
              entries={entries}
              gaps={day.showsGaps ? day.totals.gaps : null}
              now={now}
              arrivingId={null}
              freshId={null}
              onMove={(entry, to) => void day.owner.move(entry, to)}
              onOpen={day.openEntry}
              onAddAt={day.openAdd}
            />
            <NoticeBar owner={day.owner} />
          </div>
        </div>
        <OwnerDialogs day={day} sandbox={sandbox} business={business} date={date} frame={frame} now={now} />
      </main>
      <footer className="foot">
        <p>{t.demoNote}</p>
      </footer>
    </div>
  )
}
