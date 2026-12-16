import type { CSSProperties } from 'react'
import { MINUTE, type Instant, type Interval } from '@/domain/types'

/** Positions are minutes times `--ppm` (pixels per minute), so one variable scales a whole day. */
export function place(frame: Interval, { start, end }: Interval): CSSProperties {
  const from = Math.max(start, frame.start)
  const to = Math.min(end, frame.end)
  return {
    top: `calc(var(--ppm) * ${(from - frame.start) / MINUTE})`,
    height: `calc(var(--ppm) * ${Math.max(0, to - from) / MINUTE})`,
  }
}

export const dayStyle = (frame: Interval) =>
  ({ '--day-min': (frame.end - frame.start) / MINUTE }) as CSSProperties

export function hoursOf(frame: Interval): Instant[] {
  const hours: Instant[] = []
  for (let hour = frame.start; hour <= frame.end; hour += 60 * MINUTE) hours.push(hour)
  return hours
}
