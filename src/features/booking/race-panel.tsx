'use client'

import { bookedResource } from '@/domain/catalog'
import type { Business } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import type { Race, Runner } from './use-race'

type Props = { business: Business; race: Race; onAgain: (() => void) | null }

const count = (runners: Runner[], state: Runner['state']) => runners.filter((runner) => runner.state === state).length

/** One row per request. The bar is the time until its answer, all on the same scale. */
export function RacePanel({ business, race, onAgain }: Props) {
  const { lang, t, f } = useLanguage()
  const { target, runners, isRunning, error } = race
  if (!target) return null
  const answered = runners.flatMap(({ ms }) => (ms === null ? [] : [ms]))
  const slowest = Math.max(1, ...answered)
  const person = bookedResource(business, target.resourceId).name[lang]
  const [won, lost, failed] = [count(runners, 'won'), count(runners, 'lost'), count(runners, 'error')]
  const label = { sent: t.race.pending, won: t.race.won, lost: t.race.lost, error: t.race.error }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="race-title">
      <div>
        <h2 id="race-title" className="font-display text-2xl leading-tight">
          {t.race.title(runners.length || 20)}
        </h2>
        <p className="text-sm text-(--soft)">
          {f.list(f.range(target.start, target.end), person)}
        </p>
      </div>
      <ol className="race">
        {runners.map(({ index, state, ms }) => (
          <li key={index} data-state={state}>
            <span className="race-index">{index}</span>
            <span className="race-track" aria-hidden="true">
              <span style={{ inlineSize: ms === null ? '0%' : `${(ms / slowest) * 100}%` }} />
            </span>
            <span className="race-ms">{ms === null ? '' : t.race.milliseconds(ms)}</span>
            <span className="race-state">{label[state]}</span>
          </li>
        ))}
      </ol>
      <div role="status" className="min-h-12">
        {error ? (
          <p className="problem">{error.code === 'offline' ? t.offline : t.errors[error.code]}</p>
        ) : isRunning ? (
          <p>{t.race.running}</p>
        ) : (
          <>
            <p className="font-display text-xl">{won > 0 ? t.race.result(won, lost) : t.race.noneWon(lost)}</p>
            <p className="text-sm">
              {failed > 0 && `${t.race.failed(failed)} `}
              {answered.length > 0 &&
                t.race.timing(t.race.milliseconds(Math.min(...answered)), t.race.milliseconds(slowest))}
            </p>
          </>
        )}
      </div>
      <p className="text-sm text-(--soft)">{t.race.note} {race.guard && t.race.guard[race.guard]}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button" disabled={isRunning} onClick={race.close}>
          {t.race.back}
        </button>
        {onAgain && (
          <button type="button" className="button-quiet" disabled={isRunning} onClick={onAgain}>
            {t.race.again}
          </button>
        )}
      </div>
    </section>
  )
}
