'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  recordNursingNoteSchema,
  recordVitalsSchema,
} from './validations'

// ─── Result Types ─────────────────────────────────────────────────────────────

export type NursingActionResult = {
  success?: boolean
  error?: string
  recordId?: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function revalidateNursingViews(encounterId?: string) {
  revalidatePath('/dashboard/nurse')
  revalidatePath('/dashboard/nurse/patients')
  revalidatePath('/dashboard/nurse/vitals')
  revalidatePath('/dashboard/nurse/notes')
  revalidatePath('/dashboard/doctor')
  revalidatePath('/dashboard/doctor/encounters')
  if (encounterId) {
    revalidatePath(`/dashboard/doctor/encounters/${encounterId}`)
  }
}

function mapNursingError(error: { code?: string; message?: string }): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    if (message.includes('No active department assigned')) {
      return 'An administrator must assign an active department to your staff profile before recording nursing data.'
    }
    return 'You do not have permission to record nursing data for this patient or department.'
  }

  if (error.code === 'P0002') {
    if (message.includes('Admission not found')) {
      return 'The associated admission record could not be found.'
    }
    return 'The selected clinical encounter could not be found.'
  }

  if (message.includes('discharged or transferred admission')) {
    return 'Cannot record nursing data because this admission has already been discharged or transferred.'
  }

  if (message.includes('open clinical encounter')) {
    return 'Vitals and nursing notes can only be recorded on an OPEN clinical encounter. Ask the attending doctor to start an inpatient consultation first.'
  }

  if (message.includes('Patient does not match')) {
    return 'The selected patient does not match the clinical encounter. Please refresh and select again.'
  }

  if (message.includes('changed concurrently')) {
    return 'This patient record was updated concurrently. Please refresh the page and try again.'
  }

  if (message.includes('at least one vital sign')) {
    return 'Enter at least one vital sign measurement before saving.'
  }

  if (
    message.includes('Temperature must be') ||
    message.includes('blood pressure') ||
    message.includes('Heart rate must be') ||
    message.includes('Respiratory rate must be') ||
    message.includes('Oxygen saturation must be') ||
    message.includes('Weight must be') ||
    message.includes('Height must be') ||
    message.includes('Vitals notes cannot exceed') ||
    message.includes('Nursing note must be') ||
    message.includes('cannot be in the future') ||
    message.includes('earlier than the encounter start time')
  ) {
    return message
  }

  return 'Unable to save nursing record. Ensure migration 025 is applied and try again.'
}

// ─── Record Patient Vital Signs Action ────────────────────────────────────────

export async function recordPatientVitalsAction(
  formData: FormData
): Promise<NursingActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to record patient vital signs.' }
  }

  if (!PERMISSIONS.canRecordVitals.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to record patient vital signs.',
    }
  }

  const parsed = recordVitalsSchema.safeParse({
    encounter_id: formData.get('encounter_id'),
    patient_id: formData.get('patient_id') ?? '',
    temperature_celsius: formData.get('temperature_celsius'),
    blood_pressure_systolic: formData.get('blood_pressure_systolic'),
    blood_pressure_diastolic: formData.get('blood_pressure_diastolic'),
    heart_rate_bpm: formData.get('heart_rate_bpm'),
    respiratory_rate: formData.get('respiratory_rate'),
    oxygen_saturation: formData.get('oxygen_saturation'),
    weight_kg: formData.get('weight_kg'),
    height_cm: formData.get('height_cm'),
    notes: formData.get('notes'),
    recorded_at: formData.get('recorded_at'),
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please check the entered vital sign values and try again.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('record_patient_vitals', {
    p_encounter_id: input.encounter_id,
    p_patient_id: input.patient_id ?? null,
    p_temperature_celsius: input.temperature_celsius,
    p_blood_pressure_systolic: input.blood_pressure_systolic,
    p_blood_pressure_diastolic: input.blood_pressure_diastolic,
    p_heart_rate_bpm: input.heart_rate_bpm,
    p_respiratory_rate: input.respiratory_rate,
    p_oxygen_saturation: input.oxygen_saturation,
    p_weight_kg: input.weight_kg,
    p_height_cm: input.height_cm,
    p_notes: input.notes,
    p_recorded_at: input.recorded_at,
  })

  if (error || !data) {
    if (error) {
      console.error('Record patient vitals failed:', { code: error.code })
      return { error: mapNursingError(error) }
    }
    return { error: 'Unable to save vital signs. Please try again.' }
  }

  revalidateNursingViews(input.encounter_id)

  return {
    success: true,
    recordId: data,
  }
}

// ─── Record Nursing Note Action ───────────────────────────────────────────────

export async function recordNursingNoteAction(
  formData: FormData
): Promise<NursingActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to record a nursing note.' }
  }

  if (!PERMISSIONS.canWriteNursingNotes.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to record nursing notes.',
    }
  }

  const parsed = recordNursingNoteSchema.safeParse({
    encounter_id: formData.get('encounter_id'),
    patient_id: formData.get('patient_id') ?? '',
    note: formData.get('note'),
    noted_at: formData.get('noted_at'),
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please enter a valid nursing observation note.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('record_nursing_note', {
    p_encounter_id: input.encounter_id,
    p_note: input.note,
    p_patient_id: input.patient_id ?? null,
    p_noted_at: input.noted_at,
  })

  if (error || !data) {
    if (error) {
      console.error('Record nursing note failed:', { code: error.code })
      return { error: mapNursingError(error) }
    }
    return { error: 'Unable to save nursing note. Please try again.' }
  }

  revalidateNursingViews(input.encounter_id)

  return {
    success: true,
    recordId: data,
  }
}
