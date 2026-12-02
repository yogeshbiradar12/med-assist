'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { getDashboardPath } from '@/lib/rbac/config'

import type {
  StaffRole,
  CreatedStaffInvitation,
  StaffInvitationSummary,
} from '@/types/database'

// ─── Validation ──────────────────────────────────

const staffRoleSchema = z.enum([
  'DOCTOR',
  'NURSE',
  'RECEPTIONIST',
  'PHARMACIST',
  'LAB_STAFF',
  'BILLING_STAFF',
])

const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  role: staffRoleSchema,
})

const invitationCodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{64}$/)

const invitationIdSchema = z.string().uuid()

// ─── Result Types ────────────────────────────────

export type InvitationActionResult = {
  success?: boolean
  error?: string
  invitation?: CreatedStaffInvitation
}

export type InvitationListResult = {
  invitations: StaffInvitationSummary[]
  error?: string
}

// ─── Administrator Authorization ────────────────

async function isAdministrator(): Promise<boolean> {
  const user = await getCurrentUser()

  return user?.profile.role === 'ADMIN'
}

// ─── Create Staff Invitation ────────────────────

export async function createStaffInvitationAction(
  formData: FormData
): Promise<InvitationActionResult> {
  if (!(await isAdministrator())) {
    return {
      error: 'Administrator access required.',
    }
  }

  const parsed = createInvitationSchema.safeParse({
    email: formData.get('email'),
    role: formData.get('role'),
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid invitation details.',
    }
  }

  const supabase = await createClient()

  const { data, error } = await supabase.rpc(
    'create_staff_invitation',
    {
      p_email: parsed.data.email,
      p_role: parsed.data.role as StaffRole,
    }
  )

  if (error || !data?.length) {
    console.error('Staff invitation creation failed.')

    return {
      error: 'Unable to create invitation. Please try again.',
    }
  }

  revalidatePath('/dashboard/admin/invitations')

  return {
    success: true,
    invitation: data[0],
  }
}

// ─── List Staff Invitations ──────────────────────

export async function listStaffInvitationsAction():
  Promise<InvitationListResult> {
  if (!(await isAdministrator())) {
    return {
      invitations: [],
      error: 'Administrator access required.',
    }
  }

  const supabase = await createClient()

  const { data, error } = await supabase.rpc(
    'list_staff_invitations'
  )

  if (error) {
    console.error('Staff invitation listing failed.')

    return {
      invitations: [],
      error: 'Unable to load staff invitations.',
    }
  }

  return {
    invitations: data ?? [],
  }
}

// ─── Revoke Staff Invitation ────────────────────

export async function revokeStaffInvitationAction(
  invitationId: string
): Promise<InvitationActionResult> {
  if (!(await isAdministrator())) {
    return {
      error: 'Administrator access required.',
    }
  }

  const parsed = invitationIdSchema.safeParse(invitationId)

  if (!parsed.success) {
    return {
      error: 'Invalid invitation ID.',
    }
  }

  const supabase = await createClient()

  const { data, error } = await supabase.rpc(
    'revoke_staff_invitation',
    {
      p_invitation_id: parsed.data,
    }
  )

  if (error) {
    console.error('Staff invitation revocation failed.')

    return {
      error: 'Unable to revoke invitation.',
    }
  }

  if (data !== true) {
    return {
      error: 'This invitation is no longer available.',
    }
  }

  revalidatePath('/dashboard/admin/invitations')

  return {
    success: true,
  }
}

// ─── Redeem Staff Invitation ────────────────────

export async function redeemStaffInvitationAction(
  formData: FormData
): Promise<InvitationActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return {
      error: 'Please sign in before redeeming an invitation.',
    }
  }

  if (user.profile.role !== 'PATIENT') {
    return {
      error: 'This account is not eligible for staff activation.',
    }
  }

  const parsed = invitationCodeSchema.safeParse(
    formData.get('code')
  )

  if (!parsed.success) {
    return {
      error: 'Invalid invitation code.',
    }
  }

  const supabase = await createClient()

  const { data, error } = await supabase.rpc(
    'redeem_staff_invitation',
    {
      p_code: parsed.data,
    }
  )

  if (error) {
    console.error('Staff invitation redemption failed.')

    return {
      error:
        'Unable to redeem invitation. Verify your email and invitation code, or contact your administrator.',
    }
  }

  const assignedRole = staffRoleSchema.safeParse(data)

  if (!assignedRole.success) {
    return {
      error:
        'Unable to verify your assigned role. Please sign in again.',
    }
  }

  revalidatePath('/', 'layout')

  redirect(getDashboardPath(assignedRole.data))
}