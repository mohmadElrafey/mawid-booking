import { cookies, headers } from 'next/headers'
import { preferredLanguage, toLanguage, type Language } from '@/i18n'
import { LANGUAGE_COOKIE } from '@/lib/cookies'
import { AppError } from './errors'
import { StoreNotConfiguredError } from './store'

/** The saved choice, or the browser's preference on a first visit. */
export async function requestLanguage(): Promise<Language> {
  const saved = (await cookies()).get(LANGUAGE_COOKIE)?.value
  return saved ? toLanguage(saved) : preferredLanguage((await headers()).get('accept-language'))
}

export type Problem = 'missing' | 'storage' | 'limit' | 'error'

/** Production hides thrown messages, so a page reports a known failure as content instead of throwing. */
export function toProblem(error: unknown): Problem {
  if (error instanceof StoreNotConfiguredError) {
    console.error(error.message)
    return 'storage'
  }
  if (error instanceof AppError) {
    if (error.code === 'rate_limited') return 'limit'
    if (error.code === 'not_found' || error.code === 'expired') return 'missing'
  }
  console.error(error)
  return 'error'
}

export async function orProblem<Result>(work: () => Promise<Result>): Promise<{ data: Result } | { problem: Problem }> {
  try {
    return { data: await work() }
  } catch (error) {
    return { problem: toProblem(error) }
  }
}
