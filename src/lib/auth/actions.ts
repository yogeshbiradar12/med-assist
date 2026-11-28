'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { loginSchema, registerSchema } from '@/lib/validations'
import { getDashboardPath } from '@/lib/rbac/config'
import type { Profile, UserRole } from '@/types/database'

// ─── Types ─────────────────────────────────────────────────────────────────────

export type ActionResult = {
  error?: string
  success?: boolean
}

// ─── Login ────────────────────────────────────────────────────────────────────

export async function loginAction(formData: FormData): Promise<ActionResult> {
  const raw = {
    email: formData.get('email'),
    password: formData.get('password'),
  }

  const parsed = loginSchema.safeParse(raw)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }

  const supabase = await createClient()

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  })

  if (error) {
    // Map Supabase auth errors to user-friendly messages
    if (error.message.includes('Invalid login credentials')) {
      return { error: 'Incorrect email or password.' }
    }
    if (error.message.includes('Email not confirmed')) {
      return { error: 'Please confirm your email address before signing in.' }
    }
    return { error: 'Sign in failed. Please try again.' }
  }

  if (!data.user) {
    return { error: 'Sign in failed. Please try again.' }
  }

  // Fetch profile to get role for redirect — read from server-side only
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single()

  const typedProfile = profile as Profile | null

  if (!typedProfile) {
    // Profile missing — log out and return error to avoid redirect loop
    await supabase.auth.signOut()
    return { error: 'Account profile not found. Please contact support.' }
  }

  if (!typedProfile.is_active) {
    await supabase.auth.signOut()
    return { error: 'Your account has been deactivated. Please contact support.' }
  }

  revalidatePath('/', 'layout')
  redirect(getDashboardPath(typedProfile.role as UserRole))
}

// ─── Register (Patient only) ───────────────────────────────────────────────────

export async function registerAction(formData: FormData): Promise<ActionResult> {
  const raw = {
    email: formData.get('email'),
    password: formData.get('password'),
    full_name: formData.get('full_name'),
    phone: formData.get('phone'),
  }

  const parsed = registerSchema.safeParse(raw)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }

  const supabase = await createClient()

  // Sign up — role is NEVER passed in metadata; handle_new_user() always assigns PATIENT
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.full_name,
        // phone stored in metadata for profile trigger — no role field
        phone: parsed.data.phone ?? null,
      },
    },
  })

  if (error) {
    if (error.message.includes('User already registered')) {
      return { error: 'An account with this email already exists.' }
    }
    return { error: 'Registration failed. Please try again.' }
  }

  if (!data.user) {
    return { error: 'Registration failed. Please try again.' }
  }

  // If email confirmation is disabled in Supabase, the user is auto-confirmed
  // and we can redirect directly to patient dashboard.
  // If email confirmation is required, show success message.
  if (data.session) {
    revalidatePath('/', 'layout')
    redirect('/dashboard/patient')
  }

  return { success: true }
}

// ─── Logout ───────────────────────────────────────────────────────────────────

export async function logoutAction(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/auth/login')
}
