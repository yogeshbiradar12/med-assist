'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type {
  EligiblePatientAccountLookup,
  LinkPatientAccountResponse,
} from '@/types/database'
import {
  linkPatientAccountSchema,
  lookupPatientAccountSchema,
  unlinkPatientAccountSchema,
} from './validations'

// ─── Action Result Types ──────────────────────────────────────────────────────

export type AccountLookupResult = {
  success?: boolean
  error?: string
  notFound?: boolean
  account?: EligiblePatientAccountLookup
}

export type LinkAccountActionResult = {
  success?: boolean
  error?: string
  linked?: LinkPatientAccountResponse
}

export type UnlinkAccountActionResult = {
  success?: boolean
  error?: string
}

// ─── Error Mapping ────────────────────────────────────────────────────────────

function mapLinkingError(
  error: { code?: string; message?: string } | null
): string {
  const code = error?.code
  const message = error?.message ?? ''

  if (code === '42501') {
    if (message.includes('Staff accounts')) {
      return 'Staff accounts cannot be linked to patient medical records.'
    }
    if (message.includes('Administrator access')) {
      return 'Only administrators can unlink a patient portal account.'
    }
    return 'You do not have permission to manage patient account linking.'
  }

  if (code === '23505' || message.includes('already linked to patient record')) {
    return (
      message ||
      'This portal account is already linked to another patient record.'
    )
  }

  if (code === 'P0002') {
    if (message.includes('portal account')) {
      return 'No registered portal account was found for that email address.'
    }
    if (message.includes('Patient record')) {
      return 'Patient medical record was not found.'
    }
    return 'Requested account or patient record was not found.'
  }

  if (
    message.includes('not verified') ||
    message.includes('Inactive accounts') ||
    message.includes('reassignment is restricted') ||
    message.includes('already linked to this patient record') ||
    message.includes('In-person identity verification') ||
    message.includes('not currently linked') ||
    message.includes('unlink reason')
  ) {
    return message
  }

  return 'Unable to complete the account linking request. Ensure migration 028 is applied and try again.'
}

// ─── 1. Staff-Only: Verify Eligible Portal Account by Exact Email ─────────────

export async function lookupEligiblePatientAccountAction(
  email: string
): Promise<AccountLookupResult> {
  const user = await getCurrentUser()
  if (!user) {
    return { error: 'Please sign in to verify a portal account.' }
  }

  if (!PERMISSIONS.canLinkPatientAccounts.includes(user.profile.role)) {
    return {
      error: 'Only authorized administrators or receptionists can look up patient portal accounts.',
    }
  }

  const parsed = lookupPatientAccountSchema.safeParse({ email })
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Enter a valid email address.',
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc(
    'lookup_eligible_patient_account',
    {
      p_email: parsed.data.email,
    }
  )

  if (error) {
    console.error('Patient portal account lookup failed:', {
      code: error.code,
    })
    return { error: mapLinkingError(error) }
  }

  const account = data?.[0]
  if (!account) {
    return {
      success: true,
      notFound: true,
    }
  }

  return {
    success: true,
    account,
  }
}

// ─── 2. Staff-Only: Link Verified PATIENT Account to Patient Record ───────────

export async function linkPatientAccountAction(
  formData: FormData
): Promise<LinkAccountActionResult> {
  const user = await getCurrentUser()
  if (!user) {
    return { error: 'Please sign in to link a patient portal account.' }
  }

  if (!PERMISSIONS.canLinkPatientAccounts.includes(user.profile.role)) {
    return {
      error: 'Only authorized administrators or receptionists can link patient accounts.',
    }
  }

  const parsed = linkPatientAccountSchema.safeParse({
    patientId: formData.get('patient_id'),
    accountEmail: formData.get('account_email'),
    identityVerified: formData.get('identity_verified') === 'true',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Invalid account linking details.',
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('link_patient_account', {
    p_patient_id: parsed.data.patientId,
    p_account_email: parsed.data.accountEmail,
    p_identity_verified: parsed.data.identityVerified,
  })

  if (error) {
    console.error('Patient account link failed:', { code: error.code })
    return { error: mapLinkingError(error) }
  }

  const linked = data?.[0]
  if (!linked) {
    return { error: 'Unable to confirm account linking. Please reload.' }
  }

  revalidatePath(`/dashboard/receptionist/patients/${parsed.data.patientId}`)
  revalidatePath('/dashboard/receptionist/patients')
  revalidatePath('/dashboard/patient')
  revalidatePath('/dashboard/patient/profile')

  return {
    success: true,
    linked,
  }
}

// ─── 3. Admin-Only: Unlink Patient Portal Account (Audited) ───────────────────

export async function unlinkPatientAccountAction(
  formData: FormData
): Promise<UnlinkAccountActionResult> {
  const user = await getCurrentUser()
  if (!user) {
    return { error: 'Please sign in to perform this action.' }
  }

  if (!PERMISSIONS.canUnlinkPatientAccounts.includes(user.profile.role)) {
    return {
      error: 'Only administrators can unlink a patient portal account.',
    }
  }

  const parsed = unlinkPatientAccountSchema.safeParse({
    patientId: formData.get('patient_id'),
    reason: formData.get('reason'),
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Invalid unlink request.',
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('unlink_patient_account', {
    p_patient_id: parsed.data.patientId,
    p_reason: parsed.data.reason,
  })

  if (error) {
    console.error('Patient account unlink failed:', { code: error.code })
    return { error: mapLinkingError(error) }
  }

  revalidatePath(`/dashboard/receptionist/patients/${parsed.data.patientId}`)
  revalidatePath('/dashboard/receptionist/patients')
  revalidatePath('/dashboard/patient')
  revalidatePath('/dashboard/patient/profile')

  return { success: true }
}
