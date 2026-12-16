'use client'

import { useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { MINUTE, type Entry, type Interval, type Resource } from '@/domain/types'
import type { Placement } from './use-owner'

export const SNAP_MIN = 15
const SNAP = SNAP_MIN * MINUTE
const THRESHOLD_PX = 4

export type Draft = Placement & { entryId: string; by: 'pointer' | 'keyboard' }
type Mode = 'move' | 'resize'
type Grab = { entry: Entry; mode: Mode; x: number; y: number; offset: number; isDragging: boolean }

type Options = {
  body: RefObject<HTMLDivElement | null>
  frame: Interval
  resources: Resource[]
  onCommit: (entry: Entry, to: Placement) => void
}

const canMove = (entry: Entry) => entry.status === 'booked' || entry.status === 'arrived'

const isSame = (entry: Entry, draft: Placement) =>
  entry.resourceId === draft.resourceId && entry.start === draft.start && entry.end === draft.end

/**
 * Moves and resizes entries with a mouse or pen, and with the arrow keys. Touch is
 * left alone so that the calendar can scroll; the entry's own form covers it.
 */
export function useDrag({ body, frame, resources, onCommit }: Options) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const grab = useRef<Grab | null>(null)
  const suppressClick = useRef(false)

  /** Reads the pointer against the calendar itself, so scrolling during a drag stays correct. */
  function pointerAt(event: PointerEvent): { instant: number; resourceId: string } | null {
    const box = body.current?.getBoundingClientRect()
    if (!box) return null
    const isRtl = getComputedStyle(body.current!).direction === 'rtl'
    const along = (isRtl ? box.right - event.clientX : event.clientX - box.left) / box.width
    const index = Math.min(resources.length - 1, Math.max(0, Math.floor(along * resources.length)))
    return {
      instant: frame.start + ((event.clientY - box.top) / box.height) * (frame.end - frame.start),
      resourceId: resources[index]!.id,
    }
  }

  const snap = (instant: number) => frame.start + Math.round((instant - frame.start) / SNAP) * SNAP

  function clampMove(entry: Entry, start: number, resourceId: string): Placement {
    const length = entry.end - entry.start
    const from = Math.min(Math.max(start, frame.start), frame.end - length)
    return { resourceId, start: from, end: from + length }
  }

  function clampResize(entry: Entry, end: number): Placement {
    const until = Math.min(Math.max(end, entry.start + SNAP), frame.end)
    return { resourceId: entry.resourceId, start: entry.start, end: until }
  }

  function placementAt(event: PointerEvent, held: Grab): Placement | null {
    const at = pointerAt(event)
    if (!held.isDragging || !at) return null
    const instant = snap(at.instant - held.offset)
    return held.mode === 'move' ? clampMove(held.entry, instant, at.resourceId) : clampResize(held.entry, instant)
  }

  function finish() {
    grab.current = null
    setDraft(null)
  }

  const handlers = (entry: Entry, mode: Mode) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'touch' || event.button !== 0 || !canMove(entry)) return
      event.stopPropagation()
      const at = pointerAt(event)
      if (!at) return
      event.currentTarget.setPointerCapture(event.pointerId)
      suppressClick.current = false
      const offset = at.instant - (mode === 'move' ? entry.start : entry.end)
      grab.current = { entry, mode, x: event.clientX, y: event.clientY, offset, isDragging: false }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const held = grab.current
      if (!held || held.entry.id !== entry.id) return
      held.isDragging ||= Math.hypot(event.clientX - held.x, event.clientY - held.y) > THRESHOLD_PX
      const next = placementAt(event, held)
      if (next) setDraft({ ...next, entryId: entry.id, by: 'pointer' })
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const held = grab.current
      if (!held) return
      suppressClick.current = held.isDragging
      // The click comes in this same task, or not at all. A flag left behind would swallow the next Enter or tap.
      setTimeout(() => (suppressClick.current = false))
      // Read from this event: the drawn draft can be one move behind on a busy device.
      const dropped = placementAt(event, held)
      if (dropped && !isSame(entry, dropped)) onCommit(entry, dropped)
      finish()
    },
    onPointerCancel: finish,
  })

  function onKeyDown(event: KeyboardEvent<HTMLElement>, entry: Entry) {
    const own = draft?.entryId === entry.id ? draft : null
    if (event.key === 'Escape' && own) {
      event.preventDefault()
      setDraft(null)
      return
    }
    if (event.key === 'Enter' && own) {
      event.preventDefault()
      if (!isSame(entry, own)) onCommit(entry, own)
      setDraft(null)
      return
    }
    if (!event.key.startsWith('Arrow') || !canMove(entry)) return
    event.preventDefault()
    const current: Placement = own ?? entry
    const vertical = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    const isRtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const sideways = vertical !== 0 ? 0 : (event.key === 'ArrowRight') === !isRtl ? 1 : -1
    const index = resources.findIndex(({ id }) => id === current.resourceId) + sideways
    const resourceId = resources[index]?.id ?? current.resourceId
    const shaped = { ...entry, start: current.start, end: current.end }
    const next =
      event.shiftKey && vertical !== 0
        ? { ...clampResize(shaped, current.end + vertical * SNAP), resourceId: current.resourceId }
        : clampMove(shaped, current.start + vertical * SNAP, resourceId)
    setDraft({ ...next, entryId: entry.id, by: 'keyboard' })
  }

  /** True when the click that follows a drag should not open the entry. */
  function consumeClick(): boolean {
    const suppressed = suppressClick.current
    suppressClick.current = false
    return suppressed
  }

  return { draft, handlers, onKeyDown, consumeClick, cancel: () => setDraft(null), canMove }
}

export type Drag = ReturnType<typeof useDrag>
