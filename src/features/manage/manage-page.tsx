'use client'

import { useState } from 'react'
import { candidates } from '@/domain/availability'
import { bookedResource, serviceName } from '@/domain/catalog'
import { localDate } from '@/domain/time'
import { ConnectionBar } from '@/features/shared/connection-bar'
import { Header } from '@/features/shared/header'
import { useLanguage } from '@/features/shared/language'
import { useNow } from '@/features/shared/use-now'
import { dropEntry, putEntry, useSandbox } from '@/features/shared/use-sandbox'
import { api, toApiError, type ApiError } from '@/lib/api'
import type { Receipt } from '@/server/bookings'
import type { ManageInput } from '@/server/schemas'
import type { SandboxView } from '@/server/views'
import { ChangeTime } from './change-time'
import { Ticket } from './ticket'

type Props = { initial: SandboxView; initialReceipt: Receipt; token: string }
type Step = 'view' | 'move' | 'cancel'

/** Confirmation, and afterwards the place to move or cancel. Whoever has the link has the booking. */
export function ManagePage({ initial, initialReceipt, token }: Props) {
  const { lang, t, f } = useLanguage()
  const sandbox = useSandbox(initial, 'public')
  const now = useNow(sandbox.view.now)
  const [saved, setSaved] = useState(initialReceipt)
  const [step, setStep] = useState<Step>('view')
  const [error, setError] = useState<ApiError | null>(null)
  const [isMoved, setMoved] = useState(false)
  const [isBusy, setBusy] = useState(false)

  const business = sandbox.view.businesses[saved.entry.business]
  // The business may move or cancel it too. The shared state says where it is now.
  const live = sandbox.view.entries.find(({ id }) => id === saved.entry.id)
  const isGone = saved.entry.status !== 'cancelled' && !live && sandbox.view.version > initial.version
  const entry = {
    ...saved.entry,
    ...(live && { start: live.start, end: live.end, resourceId: live.resourceId, status: live.status }),
    ...(isGone && { status: 'cancelled' as const }),
  }
  const changeUntil = entry.start - business.rules.changeNoticeMin * 60_000
  const isCancelled = entry.status === 'cancelled'
  const canChange = entry.status === 'booked' && now <= changeUntil
  const isOffered = candidates(business, { serviceId: entry.serviceId ?? '', resourceId: entry.resourceId }).length > 0
  const deadline = f.list(f.time(changeUntil), f.day(localDate(changeUntil, business.timeZone)))
  const isMoving = step === 'move' && canChange && isOffered
  const title = isCancelled ? t.manage.cancelled : entry.end < now ? t.manage.past : t.manage.confirmed

  async function change(input: ManageInput) {
    if (isBusy) return
    setBusy(true)
    setError(null)
    setMoved(false)
    try {
      const next = await sandbox.run(
        () => api.manage(token, input),
        null,
        (receipt) => (receipt.entry.status === 'cancelled' ? dropEntry(receipt.entry.id) : putEntry(receipt.entry)),
      )
      setSaved(next)
      setMoved(input.action === 'reschedule')
      setStep('view')
    } catch (failure) {
      setError(toApiError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app" data-theme={business.id}>
      <Header />
      <ConnectionBar connection={sandbox.connection} />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:py-10">
        <h1 className="font-display mb-4 text-4xl leading-tight sm:text-5xl">{title}</h1>
        <Ticket
          business={business}
          entry={entry}
          service={serviceName(business, entry.serviceId)[lang]}
          resource={bookedResource(business, entry.resourceId).name[lang]}
        />

        <div aria-live="polite">
          {isMoved && <p className="mt-4 font-semibold">{t.manage.moved}</p>}
          {error && (
            <p className="problem mt-4">
              {error.code === 'offline' ? t.offline : t.errors[error.code]}
              {error.details.reason && ` ${t.reasons[error.details.reason]}.`}
            </p>
          )}
        </div>

        {!isCancelled && !isMoving && (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <a className="button" href={`/api/manage/${token}/calendar?lang=${lang}`} download="booking.ics">
              {t.booking.calendarFile}
            </a>
            {canChange && step === 'view' && (
              <>
                {isOffered && (
                  <button type="button" className="button-quiet" onClick={() => setStep('move')}>
                    {t.manage.changeTime}
                  </button>
                )}
                <button type="button" className="button-danger px-3" onClick={() => setStep('cancel')}>
                  {t.manage.cancel}
                </button>
              </>
            )}
          </div>
        )}

        {step === 'cancel' && canChange && (
          <section className="mt-5 border-t-2 border-(--ink) pt-4">
            <h2 className="mb-3 text-lg font-semibold">{t.manage.cancelAsk}</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="button" aria-busy={isBusy} onClick={() => void change({ action: 'cancel' })}>
                {t.manage.cancelYes}
              </button>
              <button type="button" className="button-quiet" onClick={() => setStep('view')}>
                {t.manage.cancelNo}
              </button>
            </div>
          </section>
        )}

        {isMoving && (
          <ChangeTime
            view={sandbox.view}
            business={business}
            entry={entry}
            now={now}
            isBusy={isBusy}
            onChoose={(start, resourceId) => void change({ action: 'reschedule', start, resourceId })}
            onClose={() => {
              setError(null)
              setStep('view')
            }}
          />
        )}

        {isCancelled || entry.end < now ? (
          <a className="button mt-5" href={`/b/${sandbox.view.id}/${business.id}`}>
            {t.manage.bookAgain}
          </a>
        ) : (
          !isMoving && (
            <div className="mt-5 text-(--soft)">
              {entry.status === 'booked' && (
                <p>{canChange ? t.manage.rule(deadline) : t.manage.tooLate(deadline)}</p>
              )}
              {canChange && !isOffered && <p>{t.manage.notOffered}</p>}
              <p>{t.manage.keepLink}</p>
            </div>
          )
        )}
      </main>
      <footer className="foot">
        <p>{t.demoNote}</p>
      </footer>
    </div>
  )
}
