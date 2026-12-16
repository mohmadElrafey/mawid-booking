'use client'

import { useRouter } from 'next/navigation'
import { createContext, useContext, useMemo, useTransition, type ReactNode } from 'react'
import { dictionary, type Dictionary, type Language } from '@/i18n'
import { createFormatter, type Formatter } from '@/i18n/format'
import { LANGUAGE_COOKIE } from '@/lib/cookies'

const TIME_ZONE = 'Africa/Cairo'

type LanguageValue = { lang: Language; t: Dictionary; f: Formatter }

const LanguageContext = createContext<LanguageValue | null>(null)

export function LanguageProvider({ lang, children }: { lang: Language; children: ReactNode }) {
  const value = useMemo(() => ({ lang, t: dictionary(lang), f: createFormatter(lang, TIME_ZONE) }), [lang])
  return <LanguageContext value={value}>{children}</LanguageContext>
}

export function useLanguage(): LanguageValue {
  const value = useContext(LanguageContext)
  if (!value) throw new Error('useLanguage needs a LanguageProvider')
  return value
}

/** The server renders `lang`, `dir`, the title and all text again, so the whole document stays in step. */
export function LanguageSwitch() {
  const { lang, t } = useLanguage()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const other = lang === 'ar' ? 'en' : 'ar'
  return (
    <button
      type="button"
      lang={other}
      className="bar-link"
      aria-busy={isPending}
      onClick={() => {
        document.cookie = `${LANGUAGE_COOKIE}=${other}; path=/; max-age=31536000; samesite=lax`
        startTransition(() => router.refresh())
      }}
    >
      {t.switchLanguage}
    </button>
  )
}
