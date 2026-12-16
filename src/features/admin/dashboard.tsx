'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { BusinessContent, ContentResource, ContentService } from '@/domain/content'
import { localDate } from '@/domain/time'
import { BUSINESS_IDS, type BusinessId } from '@/domain/types'
import { Dialog } from '@/features/shared/dialog'
import { Header, Switch } from '@/features/shared/header'
import { useLanguage } from '@/features/shared/language'
import { CONTENT_LIMITS } from '@/lib/limits'
import type { EditorContent } from '@/server/content'
import type { DemoCount } from '@/server/store/types'
import { adminApi } from './api'
import { ConfirmDialog } from './confirm-dialog'
import { FormProvider, PairField, useAdminText } from './fields'
import { HoursSection } from './hours-section'
import { ItemList } from './item-list'
import { ResourceForm } from './resource-form'
import { RulesSection } from './rules-section'
import { SaveBar } from './save-bar'
import { ServiceForm } from './service-form'
import { SignInForm } from './sign-in'
import { SiteLink } from './site-link'
import { useEditor, type Editor } from './use-editor'

const TIME_ZONE = 'Africa/Cairo'

const newId = () => crypto.randomUUID().slice(0, 13)
const noText = () => ({ en: '', ar: '' })

const newService = (id: BusinessId): ContentService => ({
  id: newId(),
  name: noText(),
  durationMin: id === 'barber' ? 25 : 60,
  ...(id === 'barber' && { price: NaN }),
  hidden: false,
})

const newResource = (id: BusinessId): ContentResource => ({
  id: newId(),
  name: noText(),
  detail: noText(),
  breaks: [],
  ...(id === 'pitch' && { rate: { base: NaN, peak: NaN }, size: 5 }),
  hidden: false,
})

/** The site owner's side: what every visitor sees, for both businesses. */
export function Dashboard({ initial, count }: { initial: EditorContent; count: DemoCount }) {
  const { t } = useLanguage()
  const a = useAdminText()
  const router = useRouter()
  const editor = useEditor(initial)
  const [businessId, setBusinessId] = useState<BusinessId>('barber')
  const [isLeaving, setLeaving] = useState(false)
  const { refusals, issues } = editor

  /** After a refused save: goes to the first field with a problem, on whichever side it is. */
  const [handled, setHandled] = useState(0)
  if (refusals !== handled) {
    setHandled(refusals)
    const first = [...issues.keys()][0]
    if (refusals > 0 && first) setBusinessId(first.startsWith('pitch') ? 'pitch' : 'barber')
  }
  useEffect(() => {
    if (refusals > 0) document.querySelector<HTMLElement>('main :is([aria-invalid="true"], [data-issue])')?.focus()
  }, [refusals])

  async function signOut() {
    await adminApi.signOut().catch(() => {})
    router.refresh()
  }

  return (
    <div className="app" data-theme={businessId}>
      <Header>
        <h1 className="text-lg">{a.title}</h1>
        <Switch
          name="business"
          label={t.business.label}
          value={businessId}
          options={BUSINESS_IDS.map((value) => ({ value, label: t.business[value] }))}
          onChange={setBusinessId}
        />
        <SiteLink businessId={businessId} />
        <button type="button" className="bar-link" onClick={() => (editor.isDirty ? setLeaving(true) : void signOut())}>
          {a.signOut}
        </button>
      </Header>
      <main className="admin">
        <Overview editor={editor} count={count} businessId={businessId} />
        <FormProvider issues={issues} showsAll={refusals > 0}>
          <BusinessForm key={businessId} editor={editor} businessId={businessId} />
        </FormProvider>
        <RestoreSection editor={editor} />
      </main>
      <SaveBar editor={editor} businessId={businessId} />
      {isLeaving && (
        <ConfirmDialog
          title={a.signOutAsk}
          hint={a.save.discardHint}
          yes={a.signOut}
          no={t.back}
          onYes={() => void signOut()}
          onClose={() => setLeaving(false)}
        />
      )}
      {editor.error?.code === 'signed_out' && (
        <Dialog title={a.signIn.again} onClose={editor.dismissError}>
          <p>{a.signIn.againHint}</p>
          <SignInForm onSignedIn={() => void editor.retry()} />
        </Dialog>
      )}
    </div>
  )
}

function Overview({ editor, count, businessId }: { editor: Editor; count: DemoCount; businessId: BusinessId }) {
  const { f } = useLanguage()
  const a = useAdminText()
  const { live } = editor
  const own = live.content[businessId]
  const shown = (items: { hidden: boolean }[]) => items.filter(({ hidden }) => !hidden).length
  const savedAt = live.savedAt !== null && f.list(f.day(localDate(live.savedAt, TIME_ZONE)), f.time(live.savedAt))
  const numbers = [
    [count.demos, a.overview.demos(count.demos)],
    [count.bookings, a.overview.bookings(count.bookings)],
    [shown(own.services), a.overview.services[businessId]],
    [shown(own.resources), a.overview.resources[businessId]],
  ] as const
  return (
    <section className="admin-overview" aria-label={a.overview.label}>
      <div className="totals">
        <dl className="flex-wrap">
          {numbers.map(([value, label]) => (
            <div key={label}>
              <dd>{f.number(value)}</dd>
              <dt>{label}</dt>
            </div>
          ))}
        </dl>
      </div>
      <p className="text-sm text-(--soft)">
        {live.isOriginal && !live.isBroken && `${a.overview.original} `}
        {savedAt && a.overview.savedAt(savedAt)}
      </p>
      {live.isBroken && <p className="problem">{a.overview.broken}</p>}
    </section>
  )
}

function BusinessForm({ editor, businessId }: { editor: Editor; businessId: BusinessId }) {
  const { f } = useLanguage()
  const a = useAdminText()
  const content = editor.draft[businessId]
  const { services, resources, defaults } = content
  const change = (patch: Partial<BusinessContent>) => editor.change(businessId, (current) => ({ ...current, ...patch }))
  const isBarber = businessId === 'barber'
  const longest = Math.max(1, ...services.map(({ durationMin }) => durationMin || 0))
  const usualHours = defaults.week.find(({ closed }) => !closed) ?? defaults.week[0]!
  const money = (value: number | undefined) => value !== undefined && Number.isFinite(value) && f.money(value)

  return (
    <div className="admin-columns">
      <div className="admin-column">
        <ItemList
          path={`${businessId}.services`}
          title={isBarber ? a.sections.services : a.sections.lengths}
          addLabel={isBarber ? a.list.addService : a.list.addLength}
          max={CONTENT_LIMITS.services}
          items={services}
          summary={({ durationMin, price }) => (
            <>
              {f.list(durationMin > 0 && f.duration(durationMin), money(price))}
              <span
                className="option-length"
                aria-hidden="true"
                style={{ inlineSize: `${((durationMin || 0) / longest) * 100}%` }}
              />
            </>
          )}
          form={(service, path, onChange) => <ServiceForm service={service} path={path} onChange={onChange} />}
          create={() => newService(businessId)}
          onChange={(next) => change({ services: next })}
          onRemove={({ id }) =>
            change({
              services: services.filter((service) => service.id !== id),
              resources: resources.map((resource) =>
                resource.serviceIds
                  ? { ...resource, serviceIds: resource.serviceIds.filter((offered) => offered !== id) }
                  : resource,
              ),
            })
          }
        />
        <ItemList
          path={`${businessId}.resources`}
          title={a.sections.resources[businessId]}
          addLabel={a.list.addResource[businessId]}
          max={CONTENT_LIMITS.resources}
          items={resources}
          summary={({ detail, rate }) => <ResourceFacts detail={detail} base={money(rate?.base)} peak={money(rate?.peak)} />}
          form={(resource, path, onChange) => (
            <ResourceForm resource={resource} services={services} usualHours={usualHours} path={path} onChange={onChange} />
          )}
          create={() => newResource(businessId)}
          onChange={(next) => change({ resources: next })}
          onRemove={({ id }) => change({ resources: resources.filter((resource) => resource.id !== id) })}
        />
      </div>
      <div className="admin-column">
        <section className="admin-section">
          <h2 className="font-display text-2xl">{a.sections.names}</h2>
          <PairField
            path={`${businessId}.name`}
            labels={{ en: a.fields.nameEn, ar: a.fields.nameAr }}
            value={content.name}
            max={CONTENT_LIMITS.businessName}
            onChange={(name) => change({ name })}
          />
          <PairField
            path={`${businessId}.tagline`}
            labels={{ en: a.fields.taglineEn, ar: a.fields.taglineAr }}
            value={content.tagline}
            max={CONTENT_LIMITS.tagline}
            onChange={(tagline) => change({ tagline })}
          />
        </section>
        <HoursSection
          path={`${businessId}.defaults.week`}
          week={defaults.week}
          onChange={(week) => change({ defaults: { ...defaults, week } })}
        />
        <RulesSection businessId={businessId} content={content} onChange={change} />
      </div>
    </div>
  )
}

type FactsProps = { detail: ContentResource['detail']; base: string | false; peak: string | false }

function ResourceFacts({ detail, base, peak }: FactsProps) {
  const { lang, t, f } = useLanguage()
  return f.list(detail[lang], base && t.booking.perHour(base), peak && `${t.booking.peak} ${peak}`)
}

function RestoreSection({ editor }: { editor: Editor }) {
  const { t } = useLanguage()
  const a = useAdminText()
  const [isAsking, setAsking] = useState(false)
  const { isOriginal, isBroken } = editor.live
  return (
    <section className="admin-section">
      <div>
        <h2 className="font-display text-2xl">{a.sections.restore}</h2>
        <p className="text-sm text-(--soft)">{isOriginal && !isBroken ? a.restore.already : a.restore.hint}</p>
      </div>
      {(!isOriginal || isBroken) && (
        <button type="button" className="button-quiet self-start" disabled={editor.isSaving} onClick={() => setAsking(true)}>
          {a.restore.submit}
        </button>
      )}
      {isAsking && (
        <ConfirmDialog
          title={a.restore.ask}
          hint={a.restore.askHint}
          yes={a.restore.yes}
          no={t.back}
          onYes={() => void editor.restore()}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  )
}
