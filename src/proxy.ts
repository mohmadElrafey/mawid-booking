import { NextResponse, type NextRequest } from 'next/server'
import { DEMO_COOKIE } from '@/lib/cookies'

const isDev = process.env.NODE_ENV === 'development'

function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    // React's development build needs eval for its error stacks; production does not.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // Block positions and lengths are style attributes. They carry numbers only, never user text.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

const randomId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Another site shows this one as a picture or a frame. Nothing would appear, but each view would create a demo. */
const isEmbeddedElsewhere = ({ headers }: NextRequest) =>
  headers.get('sec-fetch-site') === 'cross-site' && headers.get('sec-fetch-dest') !== 'document'

/** Sets the content policy for every page, and gives a first-time visitor the id of their own demo. */
export function proxy(request: NextRequest) {
  if (isEmbeddedElsewhere(request)) return new NextResponse(null, { status: 403 })
  const policy = contentSecurityPolicy(randomId())
  const isNewVisitor = !/^[\w-]{22}$/.test(request.cookies.get(DEMO_COOKIE)?.value ?? '')
  const demoId = randomId()
  if (isNewVisitor) request.cookies.set(DEMO_COOKIE, demoId)

  const headers = new Headers(request.headers)
  headers.set('Content-Security-Policy', policy)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', policy)
  if (isNewVisitor && request.nextUrl.pathname === '/') {
    response.cookies.set(DEMO_COOKIE, demoId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
    })
  }
  return response
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|.*\\.(?:png|svg|ico|webp|woff2?)$).*)'],
}
