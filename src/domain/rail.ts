import type { Reason, Start } from './availability'
import { subtract } from './intervals'
import { MINUTE, type Instant, type Interval } from './types'

export type RailRow =
  | (Interval & { kind: 'free'; option: Start })
  | (Interval & { kind: 'closed'; reason: Reason })

const SLIVER = 10 * MINUTE

/**
 * Lays the starts of a day out as lengths of time: a free start runs to the next
 * one, and everything between is one stretch with the reason it is unavailable.
 */
export function railRows(starts: Start[], dayEnd: Instant, stepMin: number): RailRow[] {
  const rows: RailRow[] = starts.flatMap((option, index) => {
    if (option.free.length === 0) return []
    const next = starts[index + 1]
    const step = Math.min(option.start + stepMin * MINUTE, dayEnd)
    const end = Math.min(step, option.end)
    // A leftover of a few minutes is not worth a stretch of its own.
    const rest = (next?.start ?? step) - end
    const reach = next?.free.length ? next.start : rest > 0 && rest <= SLIVER ? end + rest : end
    return [{ kind: 'free' as const, option, start: option.start, end: reach }]
  })

  const taken = [...rows]
  const closed: (Interval & { kind: 'closed'; reason: Reason })[] = []
  starts.forEach((option, index) => {
    if (option.free.length > 0 && index + 1 === starts.length) return
    const stretch = { start: option.start, end: starts[index + 1]?.start ?? dayEnd }
    const reason = option.reason ?? starts[index + 1]?.reason
    if (!reason) return
    for (const part of subtract(stretch, taken)) {
      const last = closed.at(-1)
      if (last && last.reason === reason && last.end === part.start) last.end = part.end
      else closed.push({ kind: 'closed', reason, ...part })
    }
  })
  return [...rows, ...closed].sort((a, b) => a.start - b.start)
}
