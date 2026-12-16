'use client'

import type { Business, Instant, Interval, LocalDate } from '@/domain/types'
import type { Sandbox } from '@/features/shared/use-sandbox'
import { AddDialog } from './add-dialog'
import { EntryDialog } from './entry-dialog'
import { SettingsDialog } from './settings-dialog'
import type { OwnerDay } from './use-owner-day'

type Props = {
  day: OwnerDay
  sandbox: Sandbox
  business: Business
  date: LocalDate
  frame: Interval
  now: Instant
}

export function OwnerDialogs({ day, sandbox, business, date, frame, now }: Props) {
  const { open, owner, close, settings } = day
  if (!open) return null
  if (open.kind === 'settings') return <SettingsDialog settings={settings} date={date} owner={owner} onClose={close} />
  if (open.kind === 'add') return <AddDialog business={business} frame={frame} at={open.at} owner={owner} onClose={close} />
  // Someone else may cancel the booking while its form is open.
  const entry = sandbox.view.entries.find(({ id }) => id === open.id)
  return entry ? (
    <EntryDialog business={business} entry={entry} frame={frame} now={now} owner={owner} onClose={close} />
  ) : null
}
