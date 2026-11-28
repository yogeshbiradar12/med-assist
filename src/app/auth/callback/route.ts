import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import type { NextRequest } from 'next/server'
import { getDashboardPath } from '@/lib/rbac/config'
import type { Profile, UserRole } from '@/types/database'

/**
 * Auth callback handler — exchanges the code from email confirmation links.
 * Supabase redirects here after email confirmation.
 * Configure Site URL and Redirect URL in Supabase Dashboard:
 *   Authentication → URL Configuration → Redirect URLs: http://localhost:3000/auth/callback
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/dashboard/patient'

  if (!code) {
    return NextResponse.redirect(`${origin}/auth/login?error=missing_code`)
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)

  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/auth/login?error=auth_callback_failed`)
  }

  // Look up DB profile for role-based redirect
  const { data: profileData } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single()

  const profile = profileData as Profile | null

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut()
    return NextResponse.redirect(`${origin}/auth/login?error=account_inactive`)
  }

  const dashboardPath = getDashboardPath(profile.role as UserRole)
  return NextResponse.redirect(`${origin}${dashboardPath}`)
}
