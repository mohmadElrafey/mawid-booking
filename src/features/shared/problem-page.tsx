'use client'

import type { Problem } from '@/server/page'
import { Header } from './header'
import { useLanguage } from './language'

export function ProblemPage({ problem }: { problem: Problem }) {
  const { t } = useLanguage()
  return (
    <div className="app" data-theme="barber">
      <Header />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-4 p-6">
        <h1 className="font-display text-4xl leading-tight">{t.problem[`${problem}Title`]}</h1>
        <p className="text-lg">{t.problem[problem]}</p>
        {/* A full load, so that the server looks again. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="button" href="/">
          {problem === 'missing' ? t.startAgain : t.problem.retry}
        </a>
      </main>
    </div>
  )
}
