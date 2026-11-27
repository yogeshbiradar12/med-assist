import { createClient } from '@/lib/supabase/server'
import type { Profile, UserRole } from '@/types/database'

type AuthenticatedUser = {
  id: string
  email?: string
  profile: Profile
}

/**
 * Returns the authenticated user's profile including their role.
 * Returns null if unauthenticated.
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (!profile) return null

  return { id: user.id, email: user.email, profile }
}

/**
 * Returns the authenticated user's role.
 * Returns null if unauthenticated or profile not found.
 */
export async function getCurrentUserRole(): Promise<UserRole | null> {
  const user = await getCurrentUser()
  return user?.profile?.role ?? null
}

/**
 * Checks whether the current user has one of the allowed roles.
 */
export async function hasRole(allowedRoles: UserRole[]): Promise<boolean> {
  const role = await getCurrentUserRole()
  if (!role) return false
  return allowedRoles.includes(role)
}

/**
 * Throws if the current user does not have one of the allowed roles.
 * Use in Server Actions and Route Handlers.
 */
export async function requireRole(allowedRoles: UserRole[]): Promise<void> {
  const allowed = await hasRole(allowedRoles)
  if (!allowed) {
    throw new Error('Unauthorized: insufficient role permissions')
  }
}

/**
 * Throws if the current user is not authenticated.
 */
export async function requireAuth() {
  const user = await getCurrentUser()
  if (!user) {
    throw new Error('Unauthorized: authentication required')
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
