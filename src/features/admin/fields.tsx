'use client'

import { createContext, useContext, useId, useState, type ReactNode } from 'react'
import type { Text } from '@/domain/types'
import { useLanguage } from '@/features/shared/language'
import { adminText } from '@/i18n/admin'
import type { Issues } from './use-editor'

type FormState = { issues: Issues; showsAll: boolean }

const FormContext = createContext<FormState>({ issues: new Map(), showsAll: false })

export function FormProvider({ issues, showsAll, children }: FormState & { children: ReactNode }) {
  return <FormContext value={{ issues, showsAll }}>{children}</FormContext>
}

export const useAdminText = () => adminText(useLanguage().lang)

/** Whether anything under this path has a problem that is already on show. */
export function useNeedsAttention(path: string): boolean {
  const { issues, showsAll } = useContext(FormContext)
  return showsAll && [...issues.keys()].some((key) => key.startsWith(`${path}.`))
}

/** A problem between several fields. It follows from a choice, so it shows at once. */
export function GroupIssue({ path, prefix }: { path: string; prefix?: string }) {
  const { issues } = useContext(FormContext)
  const a = useAdminText()
  const issue = issues.get(path)
  return (
    <div role="status" className="empty:hidden">
      {issue && (
        <p className="problem" data-issue tabIndex={-1}>
          {prefix && `${prefix}: `}
          {a.issues[issue]}
        </p>
      )}
    </div>
  )
}

/** The message for one field: after it was left, or after a save was refused. */
function useFieldIssue(path: string) {
  const { issues, showsAll } = useContext(FormContext)
  const [isTouched, setTouched] = useState(false)
  const issue = issues.get(path)
  return { issue: issue && (isTouched || showsAll) ? issue : null, onBlur: () => setTouched(true) }
}

type FieldProps = { path: string; label: string }

function Field({ id, label, problem, children }: { id: string; label: string; problem: string | null; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      {children}
      {problem && (
        <p id={`${id}-problem`} className="problem text-sm">
          {problem}
        </p>
      )}
    </div>
  )
}

type TextProps = FieldProps & { lang: 'en' | 'ar'; value: string; max: number; onChange: (value: string) => void }

function TextField({ path, label, lang, value, max, onChange }: TextProps) {
  const id = useId()
  const a = useAdminText()
  const { issue, onBlur } = useFieldIssue(path)
  return (
    <Field id={id} label={label} problem={issue && a.issues[issue]}>
      <input
        id={id}
        className="input"
        lang={lang}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        value={value}
        maxLength={max}
        autoComplete="off"
        aria-invalid={issue !== null}
        aria-describedby={issue ? `${id}-problem` : undefined}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}

type PairProps = {
  path: string
  labels: { en: string; ar: string }
  value: Text
  max: number
  onChange: (value: Text) => void
}

/** One text in both languages. The language of the page comes first. */
export function PairField({ path, labels, value, max, onChange }: PairProps) {
  const { lang } = useLanguage()
  const order = lang === 'ar' ? (['ar', 'en'] as const) : (['en', 'ar'] as const)
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {order.map((one) => (
        <TextField
          key={one}
          path={`${path}.${one}`}
          label={labels[one]}
          lang={one}
          value={value[one]}
          max={max}
          onChange={(next) => onChange({ ...value, [one]: next })}
        />
      ))}
    </div>
  )
}

type NumberProps = FieldProps & {
  /** NaN stands for an empty field. */
  value: number
  limits: { min: number; max: number }
  onChange: (value: number) => void
}

const toDigits = (value: string) =>
  value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/\D/g, '')

export function NumberField({ path, label, value, limits, onChange }: NumberProps) {
  const id = useId()
  const { f } = useLanguage()
  const a = useAdminText()
  const { issue, onBlur } = useFieldIssue(path)
  const range = a.between(f.number(limits.min), f.number(limits.max))
  const problem = issue === 'number' && !Number.isNaN(value) ? range : issue && a.issues[issue]
  return (
    <Field id={id} label={label} problem={problem}>
      <input
        id={id}
        className="input tabular-nums"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        value={Number.isFinite(value) ? value : ''}
        aria-invalid={issue !== null}
        aria-describedby={issue ? `${id}-problem` : undefined}
        onBlur={onBlur}
        onChange={(event) => {
          const digits = toDigits(event.target.value)
          onChange(digits === '' ? NaN : Number(digits))
        }}
      />
    </Field>
  )
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-2.5">
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-(--ink)"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  )
}
