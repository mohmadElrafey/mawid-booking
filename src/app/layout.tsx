import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '@fontsource/rakkas/latin-400.css'
import '@fontsource/rakkas/arabic-400.css'
import '@fontsource-variable/handjet/wght.css'
import '@fontsource-variable/mada/wght.css'
import './globals.css'
import { LanguageProvider } from '@/features/shared/language'
import { dictionary, direction } from '@/i18n'
import { requestLanguage } from '@/server/page'

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:4104')

export async function generateMetadata(): Promise<Metadata> {
  const lang = await requestLanguage()
  const { title, description, wordmark } = dictionary(lang)
  return {
    metadataBase: new URL(siteUrl),
    title,
    description,
    applicationName: wordmark,
    openGraph: {
      type: 'website',
      siteName: wordmark,
      title,
      description,
      locale: lang === 'ar' ? 'ar_EG' : 'en_GB',
      images: [{ url: '/og.png', width: 1200, height: 630, alt: title }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og.png'] },
  }
}

export const viewport: Viewport = { themeColor: '#14213d', width: 'device-width', initialScale: 1 }

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = await requestLanguage()
  return (
    <html lang={lang} dir={direction(lang)}>
      <body>
        <LanguageProvider lang={lang}>{children}</LanguageProvider>
      </body>
    </html>
  )
}
