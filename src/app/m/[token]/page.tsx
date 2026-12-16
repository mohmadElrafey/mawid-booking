import type { Metadata } from 'next'
import { ManagePage } from '@/features/manage/manage-page'
import { ProblemPage } from '@/features/shared/problem-page'
import { dictionary, listed } from '@/i18n'
import { orProblem, requestLanguage } from '@/server/page'
import { loadBooking } from '@/server/page-data'

type Props = PageProps<'/m/[token]'>

export async function generateMetadata(): Promise<Metadata> {
  const lang = await requestLanguage()
  const t = dictionary(lang)
  return { title: listed(lang, t.manage.title, t.wordmark), robots: { index: false } }
}

export default async function Page({ params }: Props) {
  const { token } = await params
  const result = await orProblem(() => loadBooking(token))
  if ('problem' in result) return <ProblemPage problem={result.problem} />
  return <ManagePage initial={result.data.view} initialReceipt={result.data.receipt} token={token} />
}
