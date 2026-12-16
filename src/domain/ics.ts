import type { Instant } from './types'

export type CalendarEvent = {
  uid: string
  start: Instant
  end: Instant
  createdAt: Instant
  title: string
  location: string
  description: string
  cancelled: boolean
}

const stamp = (instant: Instant) => new Date(instant).toISOString().replace(/[-:]|\.\d{3}/g, '')

const escapeText = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, (char) => `\\${char}`)

/** RFC 5545 limits a line to 75 octets; Arabic letters take two each. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  const lines: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 74) {
      lines.push(current)
      current = ' '
      size = 1
    }
    current += char
    size += bytes
  }
  return [...lines, current].join('\r\n')
}

export function toIcs(event: CalendarEvent): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mawid//Booking//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.uid}@mawid`,
    `DTSTAMP:${stamp(event.createdAt)}`,
    `DTSTART:${stamp(event.start)}`,
    `DTEND:${stamp(event.end)}`,
    `SUMMARY:${escapeText(event.title)}`,
    `LOCATION:${escapeText(event.location)}`,
    `DESCRIPTION:${escapeText(event.description)}`,
    `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}
