import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { verifySession, SESSION_COOKIE } from '@/lib/session'

// NOTE: middleware runs on the Edge runtime — it must NOT import Prisma/MySQL
// (Node-only). Doing so previously crashed every /admin page at runtime.
// Session verification here uses jose (edge-safe). The admin-role check lives
// in src/app/admin/layout.tsx, which runs on the Node runtime.

const PUBLIC_PATHS = [
  '/login',
  '/api/auth/login',
  '/api/auth/logout',
  '/health',
  '/api/v1',  // v1 API has its own auth (X-Module-Key/Token or session cookie)
  '/api/cron',     // cron routes enforce their own auth (Bearer CRON_SECRET)
  '/api/internal', // internal service API enforces its own auth (Bearer sk_ service key)
]

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(path => pathname === path || pathname.startsWith(path + '/'))
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Allow public paths without auth
  if (isPublicPath(pathname)) {
    return NextResponse.next()
  }

  // Static files, images, etc
  if (pathname.startsWith('/_next') || pathname.startsWith('/favicon') || pathname.includes('.')) {
    return NextResponse.next()
  }

  // Check session cookie
  const sessionToken = request.cookies.get(SESSION_COOKIE)?.value
  if (!sessionToken) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('redirect', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // Verify session (JWT via jose — edge-safe, no DB)
  const userId = await verifySession(sessionToken)
  if (!userId) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('redirect', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // Attach userId to headers for downstream use
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-user-id', userId.toString())

  return NextResponse.next({
    request: { headers: requestHeaders },
  })
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
