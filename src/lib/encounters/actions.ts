'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  completeClinicalEncounterSchema,
  startIpdConsultationSchema,
  startOpdConsultationSchema,
  updateClinicalEncounterSchema,
} from './validations'

// ─── Result Types ─────────────────────────────────────────────────────────────

export type EncounterActionResult = {
  success?: boolean
  error?: string
  encounterId?: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function revalidateEncounterViews(encounterId?: string) {
  revalidatePath('/dashboard/doctor')
  revalidatePath('/dashboard/doctor/patients')
  revalidatePath('/dashboard/doctor/appointments')
  revalidatePath('/dashboard/doctor/admissions')
  revalidatePath('/dashboard/doctor/encounters')
  revalidatePath('/dashboard/doctor/prescriptions')
  revalidatePath('/dashboard/doctor/prescriptions/new')
  revalidatePath('/dashboard/doctor/lab-orders')
  revalidatePath('/dashboard/doctor/lab-orders/new')
  if (encounterId) {
    revalidatePath(`/dashboard/doctor/encounters/${encounterId}`)
  }
  revalidatePath('/dashboard/nurse')
  revalidatePath('/dashboard/nurse/patients')
  revalidatePath('/dashboard/nurse/vitals')
  revalidatePath('/dashboard/nurse/notes')
  revalidatePath('/dashboard/receptionist')
  revalidatePath('/dashboard/receptionist/appointments')
  revalidatePath('/dashboard/patient')
  revalidatePath('/dashboard/patient/appointments')
  revalidatePath('/dashboard/patient/prescriptions')
  revalidatePath('/dashboard/patient/medical-records')
}

function mapEncounterError(error: {
  code?: string
  message?: string
}): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    return 'You do not have permission to access or modify this clinical encounter.'
  }

  if (error.code === 'P0002') {
    if (message.includes('Appointment not found')) {
      return 'The selected appointment could not be found or is not assigned to you.'
    }
    if (message.includes('Admission not found')) {
      return 'The selected admission could not be found or is not assigned to you.'
    }
    return 'The requested clinical encounter could not be found.'
  }

  if (error.code === '23505') {
    return 'An open clinical consultation already exists for this record. Refresh to resume it.'
  }

  if (message.includes('Appointment time has not arrived')) {
    return 'This OPD consultation can only be started once the scheduled appointment time has arrived.'
  }

  if (
    message.includes(
      'Consultation cannot be started for a completed, cancelled, or no-show'
    )
  ) {
    return 'A consultation cannot be started for a completed, cancelled, or no-show appointment.'
  }

  if (message.includes('IPD consultations can only be started for active admissions')) {
    return 'IPD consultations can only be started while the patient admission is active.'
  }

  if (message.includes('Completed or cancelled encounters cannot be edited')) {
    return 'Completed or cancelled clinical encounters are read-only and cannot be modified.'
  }

  if (message.includes('already been completed or cancelled')) {
    return 'This consultation has already been completed or cancelled.'
  }

  if (message.includes('Chief complaint must be')) {
    return 'Chief complaint must be between 3 and 2000 characters before completing.'
  }

  if (message.includes('Diagnosis must be')) {
    return 'Diagnosis must be between 3 and 2000 characters before completing.'
  }

  if (message.includes('Treatment plan must be')) {
    return 'Treatment plan must be between 3 and 4000 characters before completing.'
  }

  return 'Unable to save clinical encounter. Ensure migration 024 is applied and try again.'
}

// ─── Start or Resume OPD Consultation ─────────────────────────────────────────

export async function startOpdConsultationAction(
  appointmentId: string
): Promise<EncounterActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to start a consultation.' }
  }

  if (!PERMISSIONS.canWriteClinical.includes(user.profile.role)) {
    return { error: 'Only assigned doctors or administrators can start consultations.' }
  }

  const parsed = startOpdConsultationSchema.safeParse({
    appointment_id: appointmentId,
  })

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid appointment reference.',
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('start_opd_consultation', {
    p_appointment_id: parsed.data.appointment_id,
  })

  if (error || !data) {
    if (error) {
      console.error('Start OPD consultation failed:', { code: error.code })
      return { error: mapEncounterError(error) }
    }
    return { error: 'Unable to open OPD consultation. Please refresh and retry.' }
  }

  revalidateEncounterViews(data)

  return {
    success: true,
    encounterId: data,
  }
}

// ─── Start or Resume IPD Consultation ─────────────────────────────────────────

export async function startIpdConsultationAction(
  admissionId: string
): Promise<EncounterActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to start an inpatient consultation.' }
  }

  if (!PERMISSIONS.canWriteClinical.includes(user.profile.role)) {
    return {
      error: 'Only assigned doctors or administrators can start inpatient consultations.',
    }
  }

  const parsed = startIpdConsultationSchema.safeParse({
    admission_id: admissionId,
  })

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid admission reference.',
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('start_ipd_consultation', {
    p_admission_id: parsed.data.admission_id,
  })

  if (error || !data) {
    if (error) {
      console.error('Start IPD consultation failed:', { code: error.code })
      return { error: mapEncounterError(error) }
    }
    return { error: 'Unable to open IPD consultation. Please refresh and retry.' }
  }

  revalidateEncounterViews(data)

  return {
    success: true,
    encounterId: data,
  }
}

// ─── Save Open Clinical Encounter Draft ───────────────────────────────────────

export async function updateEncounterAction(
  formData: FormData
): Promise<EncounterActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to save consultation notes.' }
  }

  if (!PERMISSIONS.canWriteClinical.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to edit clinical encounters.',
    }
  }

  const parsed = updateClinicalEncounterSchema.safeParse({
    encounter_id: formData.get('encounter_id'),
    chief_complaint: formData.get('chief_complaint') ?? '',
    diagnosis: formData.get('diagnosis') ?? '',
    treatment_plan: formData.get('treatment_plan') ?? '',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please review the clinical encounter fields.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('update_clinical_encounter', {
    p_encounter_id: input.encounter_id,
    p_chief_complaint: input.chief_complaint ?? '',
    p_diagnosis: input.diagnosis ?? '',
    p_treatment_plan: input.treatment_plan ?? '',
  })

  if (error || !data) {
    if (error) {
      console.error('Update clinical encounter failed:', { code: error.code })
      return { error: mapEncounterError(error) }
    }
    return { error: 'Unable to save consultation draft. Please try again.' }
  }

  revalidateEncounterViews(data)

  return {
    success: true,
    encounterId: data,
  }
}

// ─── Complete Clinical Encounter ──────────────────────────────────────────────

export async function completeEncounterAction(
  formData: FormData
): Promise<EncounterActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to complete this consultation.' }
  }

  if (!PERMISSIONS.canWriteClinical.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to complete clinical encounters.',
    }
  }

  const parsed = completeClinicalEncounterSchema.safeParse({
    encounter_id: formData.get('encounter_id'),
    chief_complaint: formData.get('chief_complaint'),
    diagnosis: formData.get('diagnosis'),
    treatment_plan: formData.get('treatment_plan'),
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please complete chief complaint, diagnosis, and treatment plan before finishing.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('complete_clinical_encounter', {
    p_encounter_id: input.encounter_id,
    p_chief_complaint: input.chief_complaint,
    p_diagnosis: input.diagnosis,
    p_treatment_plan: input.treatment_plan,
  })

  if (error || !data) {
    if (error) {
      console.error('Complete clinical encounter failed:', { code: error.code })
      return { error: mapEncounterError(error) }
    }
    return { error: 'Unable to confirm consultation completion. Please refresh.' }
  }

  revalidateEncounterViews(data)

  return {
    success: true,
    encounterId: data,
  }
}
