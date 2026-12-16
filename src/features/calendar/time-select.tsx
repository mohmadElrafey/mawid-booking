'use client'

import { useId, type ReactNode } from 'react'

type Option = { value: number | string; label: string }
type Props = {
  label: ReactNode
  value: number | string
  options: Option[]
  onChange: (value: string) => void
  disabled?: boolean
}

export function SelectField({ label, value, options, onChange, disabled }: Props) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <select id={id} className="input" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** `current` is added when it is not on the step, so a form never shows a wrong value. */
export function steps(from: number, to: number, step: number, current?: number): number[] {
  const values = new Set<number>()
  for (let value = from; value <= to; value += step) values.add(value)
  if (current !== undefined) values.add(current)
  return [...values].sort((a, b) => a - b)
}
