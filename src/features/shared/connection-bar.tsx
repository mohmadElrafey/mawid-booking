'use client'

import { useLanguage } from './language'
import type { Connection } from './use-sandbox'

/** Silent while the page is live. */
export function ConnectionBar({ connection }: { connection: Connection }) {
  const { t } = useLanguage()
  return (
    <div role="status">
      {connection !== 'live' && (
        <p className="flex flex-wrap items-center gap-3 bg-(--you) px-4 py-2 font-semibold text-(--on-you)">
          {connection === 'offline' ? t.offline : t.ended}
          {connection === 'expired' && (
            // A full load: the demo cookie is read on the server, which then builds the new demo.
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a href="/" className="underline">
              {t.startAgain}
            </a>
          )}
        </p>
      )}
    </div>
  )
}
