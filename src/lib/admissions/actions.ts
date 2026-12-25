'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  admitPatientSchema,
  dischargePatientSchema,
  transferPatientSchema,
} from './validations'

// ─── Result Types ─────────────────────────────────────────────────────────────

export type AdmissionActionResult = {
  success?: boolean
  error?: string
  admissionId?: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function revalidateAdmissionViews() {
  revalidatePath('/dashboard/admin')
  revalidatePath('/dashboard/admin/wards')
  revalidatePath('/dashboard/receptionist')
  revalidatePath('/dashboard/receptionist/admissions')
  revalidatePath('/dashboard/receptionist/admissions/new')
  revalidatePath('/dashboard/receptionist/beds')
  revalidatePath('/dashboard/doctor')
  revalidatePath('/dashboard/doctor/admissions')
  revalidatePath('/dashboard/doctor/patients')
  revalidatePath('/dashboard/doctor/encounters')
  revalidatePath('/dashboard/nurse')
  revalidatePath('/dashboard/nurse/wards')
  revalidatePath('/dashboard/nurse/patients')
  revalidatePath('/dashboard/nurse/vitals')
  revalidatePath('/dashboard/nurse/notes')
  revalidatePath('/dashboard/patient')
  revalidatePath('/dashboard/patient/admissions')
}

function mapAdmissionError(error: {
  code?: string
  message?: string
}): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    return 'You do not have permission to perform this admission action.'
  }

  if (error.code === '23505') {
    if (
      message.includes('Patient already has an active admission') ||
      message.includes('idx_admissions_active_patient')
    ) {
      return 'This patient already has an active admission. Discharge or transfer the current admission first.'
    }

    if (
      message.includes('bed already has an active admission') ||
      message.includes('idx_admissions_active_bed')
    ) {
      return 'The selected bed was just allocated to another patient. Please choose another available bed.'
    }

    return 'A conflicting active admission already exists. Please refresh and try again.'
  }

  if (error.code === 'P0002') {
    if (message.includes('Patient not found')) {
      return 'The selected patient record could not be found.'
    }
    if (message.includes('Ward not found') || message.includes('Destination ward')) {
      return 'The selected ward could not be found.'
    }
    if (message.includes('bed')) {
      return 'The selected bed does not belong to the chosen ward or could not be found.'
    }
    return 'The requested admission record could not be found.'
  }

  if (message.includes('Selected doctor is unavailable')) {
    return 'The selected doctor is inactive or not assigned to an active department.'
  }

  if (message.includes('inactive ward')) {
    return 'Admissions and transfers are only permitted into active wards.'
  }

  if (message.includes('not available for admission')) {
    return 'The selected bed is no longer available. Only AVAILABLE beds can be allocated.'
  }

  if (message.includes('not available for transfer')) {
    return 'The selected destination bed is no longer available. Please choose another AVAILABLE bed.'
  }

  if (message.includes('already allocated to the selected bed')) {
    return 'The patient is already allocated to that bed. Please select a different bed.'
  }

  if (message.includes('Only active admissions can be transferred')) {
    return 'Only currently admitted patients can be transferred.'
  }

  if (message.includes('already been discharged or transferred')) {
    return 'This admission has already been discharged or transferred.'
  }

  if (message.includes('Admission changed concurrently')) {
    return 'This admission was updated by another user. Please refresh the page and try again.'
  }

  if (message.includes('Admission reason must be')) {
    return 'Admission reason must be between 3 and 1000 characters.'
  }

  if (message.includes('Complete the open clinical encounter before transferring')) {
    return 'Complete the open clinical encounter for this admission before transferring the patient.'
  }

  if (message.includes('Complete the open clinical encounter before discharging')) {
    return 'Complete the open clinical encounter for this admission before discharging the patient.'
  }

  if (message.includes('Discharge summary must be')) {
    return 'Discharge summary must be between 5 and 2000 characters.'
  }

  return 'Unable to complete the admission operation. Ensure migration 023 is applied and try again.'
}

// ─── Admit Patient Action (ADMIN and RECEPTIONIST only) ───────────────────────

export async function admitPatientAction(
  formData: FormData
): Promise<AdmissionActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to admit a patient.' }
  }

  if (!PERMISSIONS.canCreateAdmissions.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to admit patients.',
    }
  }

  const parsed = admitPatientSchema.safeParse({
    patient_id: formData.get('patient_id'),
    doctor_id: formData.get('doctor_id'),
    ward_id: formData.get('ward_id'),
    bed_id: formData.get('bed_id'),
    admission_reason: formData.get('admission_reason'),
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please complete all required admission fields.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('admit_patient', {
    p_patient_id: input.patient_id,
    p_doctor_id: input.doctor_id,
    p_ward_id: input.ward_id,
    p_bed_id: input.bed_id,
    p_admission_reason: input.admission_reason,
  })

  if (error || !data) {
    if (error) {
      console.error('Patient admission failed:', { code: error.code })
      return { error: mapAdmissionError(error) }
    }
    return { error: 'Unable to confirm admission. Please check the admissions list.' }
  }

  revalidateAdmissionViews()

  return {
    success: true,
    admissionId: data,
  }
}

// ─── Transfer Patient Action (ADMIN, RECEPTIONIST, or assigned DOCTOR) ────────

export async function transferPatientAction(
  formData: FormData
): Promise<AdmissionActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to transfer a patient.' }
  }

  if (!PERMISSIONS.canTransferPatients.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to transfer admitted patients.',
    }
  }

  const parsed = transferPatientSchema.safeParse({
    admission_id: formData.get('admission_id'),
    target_ward_id: formData.get('target_ward_id'),
    target_bed_id: formData.get('target_bed_id'),
    transfer_reason: formData.get('transfer_reason') ?? '',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please select a valid destination ward and available bed.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('transfer_patient', {
    p_admission_id: input.admission_id,
    p_target_ward_id: input.target_ward_id,
    p_target_bed_id: input.target_bed_id,
    p_transfer_reason: input.transfer_reason?.trim()
      ? input.transfer_reason.trim()
      : null,
  })

  if (error || !data) {
    if (error) {
      console.error('Patient transfer failed:', { code: error.code })
      return { error: mapAdmissionError(error) }
    }
    return { error: 'Unable to confirm transfer. Please refresh the admissions list.' }
  }

  revalidateAdmissionViews()

  return {
    success: true,
    admissionId: data,
  }
}

// ─── Discharge Patient Action (ADMIN or assigned DOCTOR only) ─────────────────

export async function dischargePatientAction(
  formData: FormData
): Promise<AdmissionActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to discharge a patient.' }
  }

  if (!PERMISSIONS.canDischargePatients.includes(user.profile.role)) {
    return {
      error:
        'Only the assigned doctor or an administrator can issue a clinical discharge.',
    }
  }

  const parsed = dischargePatientSchema.safeParse({
    admission_id: formData.get('admission_id'),
    discharge_summary: formData.get('discharge_summary'),
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please enter a valid clinical discharge summary.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('discharge_patient', {
    p_admission_id: input.admission_id,
    p_discharge_summary: input.discharge_summary,
  })

  if (error || !data) {
    if (error) {
      console.error('Patient discharge failed:', { code: error.code })
      return { error: mapAdmissionError(error) }
    }
    return { error: 'Unable to confirm discharge. Please refresh the admissions list.' }
  }

  revalidateAdmissionViews()

  return {
    success: true,
    admissionId: data,
  }
}
