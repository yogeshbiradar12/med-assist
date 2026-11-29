
import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import type { Profile, UserRole } from '@/types/database'
import {
  getAllowedRolesForPath,
  getDashboardPath,
  isUserRole,
} from '@/lib/rbac/config'

// ─── Authentication Types ──────────────────────

export type { UserRole }

export type AuthenticatedUser = {
  id: string
  email?: string
  profile: Profile
}

// ─── Current Authenticated User ─────────────────

/**
 * Retrieve the authenticated user and validate
 * their database profile, role and account status.
 */
export async function getCurrentUser():
  Promise<AuthenticatedUser | null> {
  const supabase = await createClient()

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    return null
  }

  const {
    data: profileData,
    error: profileError,
  } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (profileError || !profileData) {
    return null
  }

  const profile = profileData as Profile

  if (profile.is_active !== true) {
    return null
  }

  if (!isUserRole(profile.role)) {
    return null
  }

  return {
    id: user.id,
    email: user.email,
    profile,
  }
}

// ─── Current User Role ──────────────────────────

/**
 * Return the validated role of the current user.
 */
export async function getCurrentUserRole():
  Promise<UserRole | null> {
  const user = await getCurrentUser()

  return user?.profile.role ?? null
}

// ─── Role Permission Check ─────────────────────

/**
 * Check whether the current user has one of
 * the specified allowed roles.
 */
export async function hasRole(
  allowedRoles: UserRole[]
): Promise<boolean> {
  const role = await getCurrentUserRole()

  if (!role) {
    return false
  }

  return allowedRoles.includes(role)
}

// ─── Required Role Authorization ────────────────

/**
 * Enforce role permissions for server-side
 * operations and protected data access.
 */
export async function requireRole(
  allowedRoles: UserRole[]
): Promise<AuthenticatedUser> {
  const user = await getCurrentUser()

  if (!user) {
    throw new Error(
      'Unauthorized: authentication required'
    )
  }

  if (!allowedRoles.includes(user.profile.role)) {
    throw new Error(
      'Unauthorized: insufficient role permissions'
    )
  }

  return user
}

// ─── Required Authentication ───────────────────

/**
 * Require a valid authenticated and active user.
 */
export async function requireAuth():
  Promise<AuthenticatedUser> {
  const user = await getCurrentUser()

  if (!user) {
    throw new Error(
      'Unauthorized: authentication required'
    )
  }

  return user
}

// ─── Protected Page Authorization ───────────────

/**
 * Protect dashboard pages using server-side RBAC.
 *
 * Unauthenticated users are redirected to login.
 * Unknown protected routes are denied by default.
 * Users with insufficient permissions are
 * redirected to their own dashboard.
 */
export async function requirePageAuth(
  pathname: string
): Promise<AuthenticatedUser> {
  const user = await getCurrentUser()

  if (!user) {
    redirect('/auth/login')
  }

  const allowedRoles =
    getAllowedRolesForPath(pathname)

  // Deny unknown protected routes.
  if (!allowedRoles) {
    notFound()
  }

  // Prevent unauthorized role access.
  if (!allowedRoles.includes(user.profile.role)) {
    redirect(getDashboardPath(user.profile.role))
  }

  return user
}

// ─── Reusable Role Groups ───────────────────────

export const ROLE_GROUPS = {
  CLINICAL: [
    'DOCTOR',
    'NURSE',
  ] as UserRole[],

  ADMINISTRATIVE: [
    'ADMIN',
    'RECEPTIONIST',
  ] as UserRole[],

  ALL_STAFF: [
    'ADMIN',
    'DOCTOR',
    'NURSE',
    'RECEPTIONIST',
    'PHARMACIST',
    'LAB_STAFF',
    'BILLING_STAFF',
  ] as UserRole[],

  PHARMACY: [
    'ADMIN',
    'PHARMACIST',
  ] as UserRole[],

  LABORATORY: [
    'ADMIN',
    'LAB_STAFF',
    'DOCTOR',
  ] as UserRole[],

  BILLING: [
    'ADMIN',
    'BILLING_STAFF',
  ] as UserRole[],
}
