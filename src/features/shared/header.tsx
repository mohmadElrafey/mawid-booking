'use client'

import type { ReactNode } from 'react'
import { LanguageSwitch, useLanguage } from './language'

export function Header({ children }: { children?: ReactNode }) {
  const { t } = useLanguage()
  return (
    <header className="bar">
      <p className="font-display text-3xl leading-none">{t.wordmark}</p>
      {children}
      <div className="ms-auto flex items-center gap-5">
        <LanguageSwitch />
      </div>
    </header>
  )
}

type SwitchProps<Value extends string> = {
  name: string
  label: string
  value: Value
  options: { value: Value; label: string }[]
  onChange: (value: Value) => void
}

export function Switch<Value extends string>({ name, label, value, options, onChange }: SwitchProps<Value>) {
  return (
    <div className="switch" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  )
}
