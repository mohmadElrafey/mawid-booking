import type { Metadata } from 'next'
import { BUSINESSES } from '@/domain/catalog'
import { BUSINESS_IDS } from '@/domain/types'
import { CustomerPage } from '@/features/booking/customer-page'
import { ProblemPage } from '@/features/shared/problem-page'
import { listed } from '@/i18n'
import { orProblem, requestLanguage } from '@/server/page'
import { loadBusinessPage } from '@/server/page-data'

type Props = PageProps<'/b/[demoId]/[business]'>

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { business } = await params
  const lang = await requestLanguage()
  const known = BUSINESS_IDS.find((id) => id === business)
  if (!known) return {}
  const { name, tagline } = BUSINESSES[known]
  return { title: listed(lang, name[lang], tagline[lang]), robots: { index: false } }
}

export default async function Page({ params }: Props) {
  const route = await params
  const result = await orProblem(() => loadBusinessPage(route, 'public'))
  if ('problem' in result) return <ProblemPage problem={result.problem} />
  return <CustomerPage initial={result.data.view} businessId={result.data.business} />
}
