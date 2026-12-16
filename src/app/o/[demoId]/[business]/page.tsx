import type { Metadata } from 'next'
import { OwnerPage } from '@/features/calendar/owner-page'
import { ProblemPage } from '@/features/shared/problem-page'
import { dictionary, listed } from '@/i18n'
import { orProblem, requestLanguage } from '@/server/page'
import { loadBusinessPage } from '@/server/page-data'

type Props = PageProps<'/o/[demoId]/[business]'>

export async function generateMetadata(): Promise<Metadata> {
  const lang = await requestLanguage()
  const t = dictionary(lang)
  return { title: listed(lang, t.sides.owner, t.wordmark), robots: { index: false } }
}

export default async function Page({ params }: Props) {
  const route = await params
  const result = await orProblem(() => loadBusinessPage(route, 'owner'))
  if ('problem' in result) return <ProblemPage problem={result.problem} />
  return <OwnerPage initial={result.data.view} businessId={result.data.business} />
}
