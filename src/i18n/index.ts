import { ar } from './ar'
import { en, type Dictionary } from './en'

export const LANGUAGES = ['en', 'ar'] as const
export type Language = (typeof LANGUAGES)[number]
export type { Dictionary }

export const dictionary = (lang: Language): Dictionary => (lang === 'ar' ? ar : en)
export const direction = (lang: Language) => (lang === 'ar' ? 'rtl' : 'ltr')
export const toLanguage = (value: string | null | undefined): Language => (value === 'ar' ? 'ar' : 'en')

/** Joins the parts that exist with the comma of the language. */
export const listed = (lang: Language, ...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(lang === 'ar' ? '، ' : ', ')

/** Picks the first language in `Accept-Language` that is supported, by the order of preference given there. */
export function preferredLanguage(header: string | null): Language {
  const ranked = (header ?? '')
    .split(',')
    .map((part) => {
      const [tag = '', ...rest] = part.trim().toLowerCase().split(';')
      const quality = rest.find((item) => item.trim().startsWith('q='))
      return { base: tag.split('-')[0], q: quality ? Number(quality.trim().slice(2)) : 1 }
    })
    .filter(({ q }) => q > 0)
    .sort((a, b) => b.q - a.q)
  return toLanguage(ranked.find(({ base }) => base === 'ar' || base === 'en')?.base)
}
