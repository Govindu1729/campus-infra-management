import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { verifySession, SESSION_COOKIE } from '@/lib/session'
import { prisma } from '@/lib/prisma'

// Admin gate — runs on the Node runtime (server component), so Prisma is safe
// here. Middleware only verifies the session; this layout enforces the
// isSystemAdmin role for every /admin/* page (analytics, audit-logs,
// permissions, service-keys).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const token = cookies().get(SESSION_COOKIE)?.value
  const userId = token ? await verifySession(token) : null
  if (!userId) redirect('/login')

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isSystemAdmin: true },
  })
  if (!user?.isSystemAdmin) redirect('/')

  return <>{children}</>
}
