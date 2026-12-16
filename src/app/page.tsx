import { cookies, headers } from 'next/headers'
import { BUSINESS_IDS, type BusinessId } from '@/domain/types'
import { Demo } from '@/features/demo/demo'
import { ProblemPage } from '@/features/shared/problem-page'
import { DEMO_COOKIE } from '@/lib/cookies'
import { getDeps } from '@/server/deps'
import { addressKey, assertId } from '@/server/http'
import { orProblem } from '@/server/page'
import { ensureSandbox } from '@/server/sandbox'

const toBusiness = (value: unknown): BusinessId => BUSINESS_IDS.find((id) => id === value) ?? 'barber'

export default async function HomePage({ searchParams }: PageProps<'/'>) {
  const [jar, head, query] = await Promise.all([cookies(), headers(), searchParams])
  const result = await orProblem(async () =>
    // The proxy has made sure that the cookie exists, also on a first visit.
    ensureSandbox(getDeps(), assertId(jar.get(DEMO_COOKIE)?.value ?? ''), addressKey(head)),
  )
  if ('problem' in result) return <ProblemPage problem={result.problem} />
  return <Demo initial={result.data} initialBusiness={toBusiness(query.business)} />
}
