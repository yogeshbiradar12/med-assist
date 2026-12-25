'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { createPrescriptionSchema } from './validations'

// ─── Result Types ─────────────────────────────────────────────────────────────

export type PrescriptionActionResult = {
  success?: boolean
  error?: string
  prescriptionId?: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function revalidatePrescriptionViews(
  encounterId?: string,
  prescriptionId?: string
) {
  revalidatePath('/dashboard/doctor')
  revalidatePath('/dashboard/doctor/prescriptions')
  revalidatePath('/dashboard/doctor/prescriptions/new')
  revalidatePath('/dashboard/doctor/encounters')
  if (encounterId) {
    revalidatePath(`/dashboard/doctor/encounters/${encounterId}`)
  }
  if (prescriptionId) {
    revalidatePath(`/dashboard/doctor/prescriptions/${prescriptionId}`)
  }
  revalidatePath('/dashboard/pharmacist')
}

function mapPrescriptionError(error: {
  code?: string
  message?: string
}): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    if (message.includes('Only authorized doctors')) {
      return 'Only authorized doctors can issue clinical prescriptions.'
    }
    return 'You do not have permission to issue a prescription for this encounter.'
  }

  if (error.code === '23505') {
    if (message.includes('Duplicate prescription submission')) {
      return 'An identical prescription was just submitted for this encounter. Please review the existing prescription before issuing another.'
    }
    return 'A duplicate prescription submission was detected. Please refresh and check existing prescriptions.'
  }

  if (error.code === 'P0002') {
    if (message.includes('medicine')) {
      return 'One of the selected medicines is no longer available in the pharmacy catalog.'
    }
    if (message.includes('Admission')) {
      return 'The associated inpatient admission could not be found.'
    }
    return 'The selected clinical encounter could not be found.'
  }

  if (message.includes('discharged or transferred admission')) {
    return 'Prescriptions cannot be issued for an admission that has already been discharged or transferred.'
  }

  if (message.includes('open clinical encounter')) {
    return 'Prescriptions can only be issued during an OPEN clinical encounter.'
  }

  if (message.includes('Patient does not match')) {
    return 'The selected patient does not match the clinical encounter. Please refresh and try again.'
  }

  if (message.includes('currently inactive')) {
    return 'One of the selected medicines is currently inactive in the pharmacy catalog and cannot be prescribed.'
  }

  if (message.includes('Duplicate medicine selected')) {
    return 'Each medicine can only be added once per prescription. Combine duplicate rows into a single item.'
  }

  if (message.includes('changed concurrently')) {
    return 'This clinical record was updated concurrently. Please refresh and try again.'
  }

  if (
    message.includes('Dosage must be') ||
    message.includes('Frequency must be') ||
    message.includes('Duration must be') ||
    message.includes('Quantity must be') ||
    message.includes('Administration instructions must be') ||
    message.includes('Prescription notes cannot exceed') ||
    message.includes('At least one prescription item') ||
    message.includes('cannot exceed 25 medicine items')
  ) {
    return message
  }

  return 'Unable to create prescription. Ensure migration 026 is applied and try again.'
}

// ─── Create Prescription Action (DOCTOR Only) ─────────────────────────────────

export async function createPrescriptionAction(
  formData: FormData
): Promise<PrescriptionActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to issue a prescription.' }
  }

  if (!PERMISSIONS.canIssuePrescriptions.includes(user.profile.role)) {
    return {
      error:
        'Only authorized doctors can issue clinical prescriptions. Administrator accounts have read-only access.',
    }
  }

  const rawItemsJson = formData.get('items_json')
  let parsedItems: unknown = []

  if (typeof rawItemsJson === 'string' && rawItemsJson.trim()) {
    try {
      parsedItems = JSON.parse(rawItemsJson)
    } catch {
      return { error: 'Invalid prescription items payload. Please try again.' }
    }
  }

  const parsed = createPrescriptionSchema.safeParse({
    encounter_id: formData.get('encounter_id'),
    patient_id: formData.get('patient_id') ?? '',
    notes: formData.get('notes') ?? '',
    items: parsedItems,
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please complete all required prescription fields before submitting.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('create_prescription', {
    p_encounter_id: input.encounter_id,
    p_items: input.items,
    p_notes: input.notes,
    p_patient_id: input.patient_id ?? null,
  })

  if (error || !data) {
    if (error) {
      console.error('Create prescription failed:', { code: error.code })
      return { error: mapPrescriptionError(error) }
    }
    return {
      error:
        'Unable to confirm prescription creation. Please check the prescriptions list.',
    }
  }

  revalidatePrescriptionViews(input.encounter_id, data)

  return {
    success: true,
    prescriptionId: data,
  }
}
