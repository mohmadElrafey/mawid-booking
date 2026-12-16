'use client'

import { useMemo, useState } from 'react'
import { dayTotals } from '@/domain/totals'
import { MINUTE, type Business, type Entry, type Instant, type Interval, type LocalDate } from '@/domain/types'
import type { Sandbox } from '@/features/shared/use-sandbox'
import { useOwner } from './use-owner'

type Open = { kind: 'entry'; id: string } | { kind: 'add'; at: { resourceId: string; start: Instant } } | { kind: 'settings' }

const QUARTER = 15 * MINUTE

/** State of the owner's side, kept apart from its layout: the demo and the owner page arrange it differently. */
export function useOwnerDay(sandbox: Sandbox, business: Business, date: LocalDate, frame: Interval, now: Instant) {
  const owner = useOwner(sandbox, business.id)
  const [open, setOpen] = useState<Open | null>(null)
  const [showsGaps, setShowsGaps] = useState(false)
  const { entries, settings: all, waiting } = sandbox.view
  const settings = all[business.id]
  const totals = useMemo(
    () => dayTotals(business, settings, date, entries, now),
    [business, settings, date, entries, now],
  )

  /** Opens the form at the first gap that can be filled, or else at the next quarter hour. */
  function openAdd(at?: { resourceId: string; start: Instant }) {
    const gap = [...totals.gaps].sort((a, b) => a.start - b.start)[0]
    const soon = Math.min(Math.max(Math.ceil(now / QUARTER) * QUARTER, frame.start), frame.end - QUARTER)
    const fromGap = gap && { resourceId: gap.resourceId, start: Math.ceil(gap.start / (5 * MINUTE)) * 5 * MINUTE }
    setOpen({ kind: 'add', at: at ?? fromGap ?? { resourceId: business.resources[0]!.id, start: soon } })
  }

  return {
    owner,
    settings,
    totals,
    showsGaps,
    toggleGaps: () => setShowsGaps((shown) => !shown),
    waitingCount: waiting.filter(
      (item) => item.business === business.id && item.date === date && item.status === 'waiting',
    ).length,
    open,
    openEntry: (entry: Entry) => setOpen({ kind: 'entry', id: entry.id }),
    openAdd,
    openSettings: () => setOpen({ kind: 'settings' }),
    close: () => setOpen(null),
  }
}

export type OwnerDay = ReturnType<typeof useOwnerDay>
