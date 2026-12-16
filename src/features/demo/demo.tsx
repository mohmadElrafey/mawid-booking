'use client'

import { useState } from 'react'
import { BUSINESSES } from '@/domain/catalog'
import { BUSINESS_IDS, type BusinessId } from '@/domain/types'
import { ConnectionBar } from '@/features/shared/connection-bar'
import { Header, Switch } from '@/features/shared/header'
import { OpenIcon } from '@/features/shared/icons'
import { useLanguage } from '@/features/shared/language'
import { useNow } from '@/features/shared/use-now'
import { useSandbox } from '@/features/shared/use-sandbox'
import type { SandboxView } from '@/server/views'
import { Pair } from './pair'

type Side = 'customer' | 'owner'

/** Both sides of one business on one page, sharing one sandbox. */
export function Demo({ initial, initialBusiness }: { initial: SandboxView; initialBusiness: BusinessId }) {
  const { t } = useLanguage()
  const sandbox = useSandbox(initial, 'owner')
  const now = useNow(sandbox.view.now)
  const [businessId, setBusinessId] = useState(initialBusiness)
  const [side, setSide] = useState<Side>('customer')

  function chooseBusiness(next: BusinessId) {
    setBusinessId(next)
    window.history.replaceState(null, '', next === 'barber' ? '/' : `/?business=${next}`)
  }

  return (
    <div className="app" data-theme={businessId}>
      <Header>
        <h1 className="order-last basis-full text-sm md:order-none md:basis-auto md:text-base">{t.oneLine}</h1>
        <Switch
          name="business"
          label={t.business.label}
          value={businessId}
          options={BUSINESS_IDS.map((value) => ({ value, label: t.business[value] }))}
          onChange={chooseBusiness}
        />
      </Header>
      <ConnectionBar connection={sandbox.connection} />
      <nav className="view-switch" aria-label={t.views.label}>
        <Switch
          name="side"
          label={t.views.label}
          value={side}
          options={(['customer', 'owner'] as const).map((value) => ({ value, label: t.views[value] }))}
          onChange={setSide}
        />
      </nav>
      <main className="flex flex-1 flex-col">
        <Pair
          key={businessId}
          business={BUSINESSES[businessId]}
          sandbox={sandbox}
          now={now}
          side={side}
          onSide={setSide}
        />
      </main>
      <footer className="foot">
        <p>{t.demoNote}</p>
        <a className="foot-link" href={`/b/${initial.id}/${businessId}`}>
          {t.openCustomer}
          <OpenIcon />
        </a>
        <a className="foot-link" href={`/o/${initial.id}/${businessId}`}>
          {t.openOwner}
          <OpenIcon />
        </a>
      </footer>
    </div>
  )
}
