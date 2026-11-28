import { getCurrentUser } from '@/lib/auth/authorization'
import { getDashboardPath } from '@/lib/rbac/config'
import { redirect } from 'next/navigation'

/**
 * /dashboard — redirect to role-specific dashboard.
 */
export const dynamic = 'force-dynamic'

export default async function DashboardIndexPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/auth/login')
  redirect(getDashboardPath(user.profile.role))
}
