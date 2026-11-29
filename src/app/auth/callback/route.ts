import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getDashboardPath, isUserRole } from '@/lib/rbac/config'
import type { Profile } from '@/types/database'

/**
 * Authentication callback handler.
 *
 * Exchanges the authentication code for a session,
 * validates the user's database profile and redirects
 * to the dashboard assigned to their role.
 *
 * Supabase development redirect URL:
 * http://localhost:3000/auth/callback
 */

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')

  // Reject requests without an authentication code
  if (!code) {
    return NextResponse.redirect(
      new URL('/auth/login?error=missing_code', origin)
    )
  }

  const supabase = await createClient()

  // Exchange authentication code for a session
  const { data, error } =
    await supabase.auth.exchangeCodeForSession(code)

  if (error || !data.user) {
    return NextResponse.redirect(
      new URL('/auth/login?error=auth_callback_failed', origin)
    )
  }

  // Retrieve the trusted database profile
  const { data: profileData, error: profileError } =
    await supabase
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single()

  const profile = profileData as Profile | null

  // Validate profile, account status and assigned role
  if (
    profileError ||
    !profile ||
    profile.is_active !== true ||
    !isUserRole(profile.role)
  ) {
    const { error: signOutError } =
      await supabase.auth.signOut({ scope: 'local' })

    if (signOutError) {
      console.error('Authentication callback session cleanup failed.')
    }

    return NextResponse.redirect(
      new URL('/auth/login?error=account_unavailable', origin)
    )
  }

  // Redirect using the validated database role
  const dashboardPath = getDashboardPath(profile.role)

  return NextResponse.redirect(
    new URL(dashboardPath, origin)
  )
}