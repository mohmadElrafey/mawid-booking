'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, useTransition, type FormEvent } from 'react'
import { Header } from '@/features/shared/header'
import { useLanguage } from '@/features/shared/language'
import { toApiError } from '@/lib/api'
import { adminApi } from './api'
import { useAdminText } from './fields'

/** `onSignedIn` runs once the session cookie is there. */
export function SignInForm({ onSignedIn }: { onSignedIn: () => void }) {
  const { t } = useLanguage()
  const a = useAdminText()
  const id = useId()
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [isSending, setSending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (isSending) return
    if (password === '') {
      setProblem(a.signIn.missing)
      return
    }
    setSending(true)
    setProblem(null)
    try {
      await adminApi.signIn(password)
      onSignedIn()
    } catch (failure) {
      const { code } = toApiError(failure)
      setProblem(code === 'offline' ? t.offline : t.errors[code])
      setPassword('')
    } finally {
      setSending(false)
    }
  }

  return (
    // `post` keeps the password out of the address if the form is sent before the script is ready.
    <form className="flex w-full flex-col gap-3" method="post" noValidate onSubmit={submit}>
      <label htmlFor={id}>{a.signIn.password}</label>
      <input
        id={id}
        className="input"
        type="password"
        name="password"
        dir="ltr"
        autoComplete="current-password"
        maxLength={200}
        value={password}
        aria-invalid={problem !== null}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onChange={(event) => setPassword(event.target.value)}
      />
      {problem && (
        <p id={`${id}-problem`} className="problem" role="alert">
          {problem}
        </p>
      )}
      <button type="submit" className="button self-start" aria-busy={isSending}>
        {isSending ? a.signIn.sending : a.signIn.submit}
      </button>
    </form>
  )
}

export function SignInPage() {
  const a = useAdminText()
  const router = useRouter()
  const [, startTransition] = useTransition()
  return (
    <AdminNotice title={a.signIn.title}>
      <SignInForm onSignedIn={() => startTransition(() => router.refresh())} />
    </AdminNotice>
  )
}

export function NotConfiguredPage() {
  const a = useAdminText()
  return (
    <AdminNotice title={a.notConfigured.title}>
      <p className="text-lg">{a.notConfigured.text}</p>
    </AdminNotice>
  )
}

function AdminNotice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="app" data-theme="barber">
      <Header />
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-start justify-center gap-5 p-6">
        <h1 className="font-display text-4xl leading-tight">{title}</h1>
        {children}
      </main>
    </div>
  )
}
