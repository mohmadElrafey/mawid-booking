import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { Dashboard } from '@/features/admin/dashboard'
import { NotConfiguredPage, SignInPage } from '@/features/admin/sign-in'
import { ProblemPage } from '@/features/shared/problem-page'
import { dictionary, listed } from '@/i18n'
import { adminText } from '@/i18n/admin'
import { ADMIN_COOKIE } from '@/lib/cookies'
import { isSignedIn } from '@/server/admin/access'
import { adminConfig } from '@/server/admin/session'
import { readDashboard } from '@/server/content'
import { getDeps } from '@/server/deps'
import { orProblem, requestLanguage } from '@/server/page'

export async function generateMetadata(): Promise<Metadata> {
  const lang = await requestLanguage()
  return {
    title: listed(lang, adminText(lang).title, dictionary(lang).wordmark),
    robots: { index: false, follow: false },
  }
}

export default async function Page() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value
  const config = adminConfig()
  if (!config) return <NotConfiguredPage />
  if (!isSignedIn(config, token)) return <SignInPage />
  const result = await orProblem(() => readDashboard(getDeps()))
  if ('problem' in result) return <ProblemPage problem={result.problem} />
  return <Dashboard initial={result.data.editor} count={result.data.count} />
}
