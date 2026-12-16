'use client'

import { useState, type ReactNode } from 'react'
import { DownIcon, ExpandIcon, HiddenIcon, PlusIcon, ShownIcon, UpIcon } from '@/features/shared/icons'
import { useLanguage } from '@/features/shared/language'
import type { Text } from '@/domain/types'
import { ConfirmDialog } from './confirm-dialog'
import { GroupIssue, useAdminText, useNeedsAttention } from './fields'

type Item = { id: string; name: Text; hidden: boolean }

type ListProps<Value extends Item> = {
  path: string
  title: string
  addLabel: string
  max: number
  items: Value[]
  /** The short facts beside the name. */
  summary: (item: Value) => ReactNode
  /** The fields of one item. `change` replaces what it is given. */
  form: (item: Value, path: string, change: (patch: Partial<Value>) => void) => ReactNode
  create: () => Value
  onChange: (items: Value[]) => void
  onRemove: (item: Value) => void
}

/** Puts `item` at `to`, and leaves the order of the others alone. */
function placeAt<Value>(items: Value[], from: number, to: number): Value[] {
  const rest = items.filter((_, index) => index !== from)
  return [...rest.slice(0, to), items[from]!, ...rest.slice(to)]
}

/** A list in the order of the site. Each row opens in place to edit it. */
export function ItemList<Value extends Item>(props: ListProps<Value>) {
  const { path, title, addLabel, max, items, summary, form, create, onChange, onRemove } = props
  const { lang } = useLanguage()
  const a = useAdminText()
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set())
  const [removing, setRemoving] = useState<Value | null>(null)
  const [moved, setMoved] = useState('')
  const nameOf = (item: Value) => item.name[lang].trim() || a.list.unnamed

  const toggle = (id: string) =>
    setOpenIds((ids) => (ids.has(id) ? new Set([...ids].filter((other) => other !== id)) : new Set([...ids, id])))

  function add() {
    const item = create()
    onChange([...items, item])
    toggle(item.id)
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`#row-${item.id} .input`)?.focus())
  }

  function move(index: number, to: number, button: HTMLElement) {
    if (to < 0 || to >= items.length) return
    onChange(placeAt(items, index, to))
    setMoved(a.list.movedTo(nameOf(items[index]!), to + 1, items.length))
    // Moving the row in the page can take the focus away from the button.
    requestAnimationFrame(() => button.focus())
  }

  return (
    <section className="admin-section">
      <h2 className="font-display text-2xl">{title}</h2>
      <GroupIssue path={path} />
      <ol>
        {items.map((item, index) => {
          const name = nameOf(item)
          return (
            <Row
              key={item.id}
              id={item.id}
              path={`${path}.${index}`}
              name={name}
              isHidden={item.hidden}
              isOpen={openIds.has(item.id)}
              summary={summary(item)}
              onToggle={() => toggle(item.id)}
              actions={
                <>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={a.list.up(name)}
                    aria-disabled={index === 0}
                    onClick={(event) => move(index, index - 1, event.currentTarget)}
                  >
                    <UpIcon />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={a.list.down(name)}
                    aria-disabled={index === items.length - 1}
                    onClick={(event) => move(index, index + 1, event.currentTarget)}
                  >
                    <DownIcon />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={item.hidden ? a.list.show(name) : a.list.hide(name)}
                    title={item.hidden ? a.list.show(name) : a.list.hide(name)}
                    onClick={() => onChange(items.map((other) => (other === item ? { ...item, hidden: !item.hidden } : other)))}
                  >
                    {item.hidden ? <HiddenIcon /> : <ShownIcon />}
                  </button>
                </>
              }
            >
              {form(item, `${path}.${index}`, (patch) =>
                onChange(items.map((other) => (other === item ? { ...item, ...patch } : other))),
              )}
              <button type="button" className="button-danger self-start" onClick={() => setRemoving(item)}>
                {a.list.remove}
              </button>
            </Row>
          )
        })}
      </ol>
      <p className="sr-only" role="status">
        {moved}
      </p>
      {items.length < max ? (
        <button type="button" className="button-quiet self-start" onClick={add}>
          <PlusIcon />
          {addLabel}
        </button>
      ) : (
        <p className="text-sm text-(--soft)">{a.list.limit(max)}</p>
      )}
      {removing && (
        <ConfirmDialog
          title={a.list.removeAsk(nameOf(removing))}
          hint={a.list.removeHint}
          yes={a.list.removeYes}
          no={a.list.keep}
          onYes={() => onRemove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  )
}

type RowProps = {
  id: string
  path: string
  name: string
  isHidden: boolean
  isOpen: boolean
  summary: ReactNode
  actions: ReactNode
  children: ReactNode
  onToggle: () => void
}

function Row({ id, path, name, isHidden, isOpen, summary, actions, children, onToggle }: RowProps) {
  const a = useAdminText()
  const needsAttention = useNeedsAttention(path)
  const isShown = isOpen || needsAttention
  return (
    <li id={`row-${id}`} className="admin-row" data-hidden={isHidden || undefined} data-open={isShown || undefined}>
      <div className="flex items-center">
        <button type="button" className="admin-row-head" aria-expanded={isShown} aria-controls={`form-${id}`} onClick={onToggle}>
          <ExpandIcon />
          <span className="min-w-0 grow">
            <span className="admin-row-name">{name}</span>
            <span className="admin-row-facts">
              {isHidden && <strong>{a.list.hidden}</strong>}
              {summary}
            </span>
          </span>
        </button>
        {actions}
      </div>
      {needsAttention && <p className="problem px-2 pb-1 text-sm">{a.list.needsAttention}</p>}
      <GroupIssue path={`${path}.offered`} />
      {isShown && (
        <div id={`form-${id}`} className="admin-form">
          {children}
        </div>
      )}
    </li>
  )
}
