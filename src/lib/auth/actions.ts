
'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import {
  loginSchema,
  registerSchema,
} from '@/lib/validations'
import {
  getDashboardPath,
  isUserRole,
} from '@/lib/rbac/config'
import type { Profile } from '@/types/database'

// ─── Action Result ─────────────────────────────

export type ActionResult = {
  error?: string
  success?: boolean
}

// ─── Role-Specific Login ───────────────────────

export async function loginAction(
  formData: FormData
): Promise<ActionResult> {
  const raw = {
    email: formData.get('email'),
    password: formData.get('password'),
  }

  // Validate the selected portal.
  // This value is not used to grant permissions.

  const expectedRole = formData.get('expected_role')

  if (
    expectedRole !== null &&
    !isUserRole(expectedRole)
  ) {
    return {
      error: 'Invalid login portal.',
    }
  }

  const parsed = loginSchema.safeParse(raw)

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid input',
    }
  }

  const supabase = await createClient()

  const { data, error } =
    await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    })

  // Handle authentication errors.

  if (error) {
    if (
      error.code === 'invalid_credentials' ||
      error.message.includes(
        'Invalid login credentials'
      )
    ) {
      return {
        error: 'Incorrect email or password.',
      }
    }

    if (
      error.code === 'email_not_confirmed' ||
      error.message.includes('Email not confirmed')
    ) {
      return {
        error:
          'Please confirm your email address before signing in.',
      }
    }

    return {
      error: 'Sign in failed. Please try again.',
    }
  }

  if (!data.user) {
    return {
      error: 'Sign in failed. Please try again.',
    }
  }

  // Retrieve the actual role from the database.

  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single()

  const typedProfile = profile as Profile | null

  // Reject invalid or missing profiles.

  if (
    profileError ||
    !typedProfile ||
    !isUserRole(typedProfile.role)
  ) {
    const { error: signOutError } =
      await supabase.auth.signOut({
        scope: 'local',
      })

    if (signOutError) {
      console.error(
        'Authentication cleanup failed.'
      )
    }

    return {
      error:
        'Unable to verify your account. Please contact support.',
    }
  }

  // Reject inactive accounts.

  if (typedProfile.is_active !== true) {
    const { error: signOutError } =
      await supabase.auth.signOut({
        scope: 'local',
      })

    if (signOutError) {
      console.error(
        'Authentication cleanup failed.'
      )
    }

    return {
      error:
        'Your account has been deactivated. Please contact support.',
    }
  }

  // Enforce selected portal role.

  if (
    expectedRole !== null &&
    expectedRole !== typedProfile.role
  ) {
    const { error: signOutError } =
      await supabase.auth.signOut({
        scope: 'local',
      })

    if (signOutError) {
      console.error(
        'Portal mismatch session cleanup failed.'
      )

      return {
        error:
          'Unable to complete sign in safely. Please sign out and try again.',
      }
    }

    revalidatePath('/', 'layout')

    return {
      error:
        'This account is not authorized for the selected portal. Please choose your assigned role.',
    }
  }

  // Redirect using the trusted database role,
  // never the submitted portal role.

  revalidatePath('/', 'layout')

  redirect(getDashboardPath(typedProfile.role))
}

// ─── Patient Registration ──────────────────────

export async function registerAction(
  formData: FormData
): Promise<ActionResult> {
  const raw = {
    email: formData.get('email'),
    password: formData.get('password'),
    full_name: formData.get('full_name'),
    phone: formData.get('phone'),
  }

  const parsed = registerSchema.safeParse(raw)

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid input',
    }
  }

  const supabase = await createClient()

  // Public registration does not accept staff roles.
  // The database trigger assigns PATIENT.

  const { data, error } =
    await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: {
          full_name: parsed.data.full_name,
          phone: parsed.data.phone ?? null,
        },
      },
    })

  if (error) {
    // Reduce registered-email disclosure.

    if (
      error.code === 'user_already_exists' ||
      error.message.includes(
        'User already registered'
      )
    ) {
      return {
        success: true,
      }
    }

    return {
      error:
        'Registration failed. Please try again.',
    }
  }

  if (!data.user) {
    return {
      error:
        'Registration failed. Please try again.',
    }
  }

  if (data.session) {
    revalidatePath('/', 'layout')

    redirect('/dashboard/patient')
  }

  return {
    success: true,
  }
}

// ─── Logout ────────────────────────────────────

export async function logoutAction():
  Promise<void> {
  const supabase = await createClient()

  const { error } = await supabase.auth.signOut()

  if (error) {
    console.error('Sign out failed.')

    throw new Error(
      'Unable to sign out. Please try again.'
    )
  }

  revalidatePath('/', 'layout')

  redirect('/auth/login')
}// ─── Email OTP Verification ──────────────────────

export async function verifyEmailOtpAction(
  formData: FormData
): Promise<ActionResult> {
  const email = String(
    formData.get('email') ?? ''
  ).trim().toLowerCase()

  const token = String(
    formData.get('otp') ?? ''
  ).trim()

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return {
      error: 'Invalid email address.',
    }
  }

 if (!/^\d{8}$/.test(token)) {
  return {
    error: 'Enter a valid eight-digit verification code.',
  }
}

  const supabase = await createClient()

  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: 'email',
  })

  if (error || !data.user || !data.session) {
    return {
      error:
        'Invalid or expired verification code. Please try again.',
    }
  }

  const { data: profileData, error: profileError } =
    await supabase
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single()

  const profile = profileData as Profile | null

  if (
    profileError ||
    !profile ||
    profile.is_active !== true ||
    !isUserRole(profile.role)
  ) {
    await supabase.auth.signOut({ scope: 'local' })

    return {
      error: 'Unable to verify your account.',
    }
  }

  revalidatePath('/', 'layout')

  redirect(getDashboardPath(profile.role))
}


// ─── Resend Signup OTP ───────────────────────────

export async function resendEmailOtpAction(
  formData: FormData
): Promise<ActionResult> {
  const email = String(
    formData.get('email') ?? ''
  ).trim().toLowerCase()

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return {
      error: 'Invalid email address.',
    }
  }

  const supabase = await createClient()

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
  })

  if (error) {
    return {
      error:
        'Unable to resend the code. Please wait and try again.',
    }
  }

  return {
    success: true,
  }
}
