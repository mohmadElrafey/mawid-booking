import type { Interval } from './types'

/** Half-open: an interval that ends when another starts does not overlap it. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end
}

export function contains(outer: Interval, inner: Interval): boolean {
  return outer.start <= inner.start && inner.end <= outer.end
}

export function intersect(a: Interval, b: Interval): Interval | null {
  const start = Math.max(a.start, b.start)
  const end = Math.min(a.end, b.end)
  return start < end ? { start, end } : null
}

/** What is left of `from` once every interval in `cuts` is removed, in order. */
export function subtract(from: Interval, cuts: Interval[]): Interval[] {
  const left: Interval[] = []
  let cursor = from.start
  for (const cut of [...cuts].sort((a, b) => a.start - b.start)) {
    if (cut.end <= cursor || cut.start >= from.end) continue
    if (cut.start > cursor) left.push({ start: cursor, end: cut.start })
    cursor = Math.max(cursor, cut.end)
  }
  if (cursor < from.end) left.push({ start: cursor, end: from.end })
  return left
}

export function total(intervals: Interval[]): number {
  return intervals.reduce((sum, { start, end }) => sum + (end - start), 0)
}
