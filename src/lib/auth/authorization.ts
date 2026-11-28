import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import type { Profile, UserRole } from '@/types/database'
import { getAllowedRolesForPath, getDashboardPath } from '@/lib/rbac/config'// Re-export existing utilities
export type { UserRole }

export type AuthenticatedUser = {
  id: string
  email?: string
  profile: Profile
}

/**
 * Returns the authenticated user with their DB profile.
 * Reads the profile from the DATABASE (not JWT claims) — cannot be forged by the client.
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) return null

  const { data: profileData } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  const profile = profileData as Profile | null

  if (!profile) return null
  if (!profile.is_active) return null

  return { id: user.id, email: user.email, profile }
}

/**
 * Returns the user's role from the DATABASE profile.
 * Never trusts JWT claims or client-supplied values.
 */
export async function getCurrentUserRole(): Promise<UserRole | null> {
  const user = await getCurrentUser()
  return user?.profile?.role ?? null
}

/**
 * Returns true if the current user has one of the allowed roles.
 */
export async function hasRole(allowedRoles: UserRole[]): Promise<boolean> {
  const role = await getCurrentUserRole()
  if (!role) return false
  return allowedRoles.includes(role)
}

/**
 * Throws if the current user does not have one of the allowed roles.
 * Use in Server Actions and Route Handlers only.
 */
export async function requireRole(allowedRoles: UserRole[]): Promise<AuthenticatedUser> {
  const user = await getCurrentUser()
  if (!user) {
    throw new Error('Unauthorized: authentication required')
  }
  if (!allowedRoles.includes(user.profile.role)) {
    throw new Error('Unauthorized: insufficient role permissions')
  }
  return user
}

/**
 * Throws if the current user is not authenticated.
 */
export async function requireAuth(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser()
  if (!user) {
    throw new Error('Unauthorized: authentication required')
  }
  return user
}

/**
 * Server Component guard: redirects to login if unauthenticated,
 * or to access-denied if the role is not allowed for this path.
 * Returns the authenticated user on success.
 */
export async function requirePageAuth(pathname: string): Promise<AuthenticatedUser> {
  const user = await getCurrentUser()

  if (!user) {
    redirect('/auth/login')
  }

  const allowedRoles = getAllowedRolesForPath(pathname)
  if (allowedRoles && !allowedRoles.includes(user.profile.role)) {
    // Redirect to the user's own dashboard instead of a generic 403
    redirect(getDashboardPath(user.profile.role))
  }

  return user
}

// ─── Role predicates ─────────────────────────────────────────────────────────

export const ROLE_GROUPS = {
  CLINICAL: ['DOCTOR', 'NURSE'] as UserRole[],
  ADMINISTRATIVE: ['ADMIN', 'RECEPTIONIST'] as UserRole[],
  ALL_STAFF: ['ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'PHARMACIST', 'LAB_STAFF', 'BILLING_STAFF'] as UserRole[],
  PHARMACY: ['ADMIN', 'PHARMACIST'] as UserRole[],
  LABORATORY: ['ADMIN', 'LAB_STAFF', 'DOCTOR'] as UserRole[],
  BILLING: ['ADMIN', 'BILLING_STAFF'] as UserRole[],
}
