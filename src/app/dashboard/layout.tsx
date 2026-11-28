
import { getCurrentUser } from '@/lib/auth/authorization'
import { DashboardShell } from '@/components/dashboard/shell'
import { redirect } from 'next/navigation'

/**
 * Shared dashboard layout — wraps all /dashboard/* routes.
 * Server Component: reads user from DB, never trusts client state.
 * Cache disabled per-user via dynamic rendering.
 */
export const dynamic = 'force-dynamic'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getCurrentUser()

  if (!user) {
    redirect('/auth/login')
  }

  return (
    <DashboardShell
      role={user.profile.role}
      userName={user.profile.full_name}
      userEmail={user.email}
    >
      {children}
    </DashboardShell>
  )
}
