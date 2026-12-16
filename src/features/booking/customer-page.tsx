'use client'

import { useRouter } from 'next/navigation'
import { BUSINESSES } from '@/domain/catalog'
import { dayFrame, upcomingFrame } from '@/domain/frame'
import type { BusinessId } from '@/domain/types'
import { ConnectionBar } from '@/features/shared/connection-bar'
import { Header } from '@/features/shared/header'
import { useLanguage } from '@/features/shared/language'
import { useNow } from '@/features/shared/use-now'
import { useSandbox } from '@/features/shared/use-sandbox'
import type { Receipt } from '@/server/bookings'
import type { SandboxView } from '@/server/views'
import { CustomerSide } from './customer-side'
import { useBooking } from './use-booking'
import { useWaiting } from './use-waiting'

/** The booking page a business would share. It receives taken times only, never names. */
export function CustomerPage({ initial, businessId }: { initial: SandboxView; businessId: BusinessId }) {
  const { lang, t, f } = useLanguage()
  const router = useRouter()
  const business = BUSINESSES[businessId]
  const sandbox = useSandbox(initial, 'public')
  const now = useNow(sandbox.view.now)
  const booking = useBooking(sandbox, business, now)
  const waiting = useWaiting(sandbox, businessId)
  const frame = upcomingFrame(dayFrame(business, booking.week.settings, booking.date, []), now)
  const showReceipt = ({ token }: Receipt) => router.push(`/m/${token}`)

  async function book() {
    const receipt = await booking.submit()
    if (receipt) showReceipt(receipt)
  }

  return (
    <div className="app" data-theme={businessId}>
      <Header />
      <ConnectionBar connection={sandbox.connection} />
      <main className="flex flex-1 flex-col">
        <h1 className="sr-only">{f.list(business.name[lang], business.tagline[lang])}</h1>
        <div className="stage" data-view="customer">
          <CustomerSide
            business={business}
            booking={booking}
            waiting={waiting}
            frame={frame}
            onSubmit={() => void book()}
            onAccepted={showReceipt}
          />
        </div>
      </main>
      <footer className="foot">
        <p>{t.demoNote}</p>
      </footer>
    </div>
  )
}
