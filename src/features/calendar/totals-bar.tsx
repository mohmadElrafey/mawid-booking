'use client'

import type { DayTotals } from '@/domain/totals'
import { ClockIcon, PlusIcon } from '@/features/shared/icons'
import { useLanguage } from '@/features/shared/language'

type Props = {
  totals: DayTotals
  waitingCount: number
  showsGaps: boolean
  onToggleGaps: () => void
  onAdd: () => void
  onSettings: () => void
}

export function TotalsBar({ totals, waitingCount, showsGaps, onToggleGaps, onAdd, onSettings }: Props) {
  const { t, f } = useLanguage()
  return (
    <div className="totals">
      <dl>
        <div>
          <dd>{f.percent(totals.occupancy)}</dd>
          <dt>{t.owner.occupancy}</dt>
        </div>
        <div>
          <dd>{f.money(totals.revenue)}</dd>
          <dt>{t.owner.revenue}</dt>
        </div>
      </dl>
      <button
        type="button"
        className="totals-gaps"
        aria-pressed={showsGaps}
        title={t.owner.gapsShow}
        disabled={totals.gaps.length === 0}
        onClick={onToggleGaps}
      >
        <b>{f.number(totals.gaps.length)}</b>
        <span>
          {f.list(t.owner.gaps(totals.gaps.length), totals.gapMinutes > 0 && f.duration(totals.gapMinutes))}
        </span>
      </button>
      {waitingCount > 0 && <p className="totals-waiting">{t.owner.waiting(waitingCount)}</p>}
      <div className="ms-auto flex gap-2">
        <button type="button" className="button-quiet" onClick={onSettings}>
          <ClockIcon />
          {t.owner.settings}
        </button>
        <button type="button" className="button" onClick={onAdd}>
          <PlusIcon />
          {t.owner.add}
        </button>
      </div>
    </div>
  )
}
