
'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { patientSchema } from '@/lib/validations'

// ==========================================
// Patient registration result
// ==========================================

export type PatientRegistrationResult = {
  success?: boolean
  error?: string
  patient?: {
    patient_id: string
    patient_mrn: string
  }
}

// ==========================================
// Secure patient registration
// ==========================================

export async function registerPatientAction(
  formData: FormData
): Promise<PatientRegistrationResult> {

  // 1. Verify authenticated and active user

  const user = await getCurrentUser()

  if (!user) {
    return {
      error: 'Please sign in to register a patient.',
    }
  }

  // 2. Verify role permissions

  if (
    !PERMISSIONS.canWritePatients.includes(
      user.profile.role
    )
  ) {
    return {
      error: 'You do not have permission to register patients.',
    }
  }

  // 3. Validate patient information

  const parsed = patientSchema.safeParse({
    full_name: formData.get('full_name'),
    date_of_birth: formData.get('date_of_birth'),
    gender: formData.get('gender'),
    phone: formData.get('phone'),

    blood_group:
      formData.get('blood_group') ?? '',

    email:
      formData.get('email') ?? '',

    address:
      formData.get('address') ?? '',

    emergency_contact_name:
      formData.get('emergency_contact_name') ?? '',

    emergency_contact_phone:
      formData.get('emergency_contact_phone') ?? '',

    allergies:
      formData.get('allergies') ?? '',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid patient information.',
    }
  }

  const patient = parsed.data

  // 4. Initialize authenticated Supabase client

  const supabase = await createClient()

  // 5. Register patient through secure RPC

  const { data, error } = await supabase.rpc(
    'register_patient',
    {
      p_full_name: patient.full_name,
      p_date_of_birth: patient.date_of_birth,
      p_gender: patient.gender,
      p_phone: patient.phone,

      p_blood_group:
        patient.blood_group || null,

      p_email:
        patient.email || null,

      p_address:
        patient.address || null,

      p_emergency_contact_name:
        patient.emergency_contact_name || null,

      p_emergency_contact_phone:
        patient.emergency_contact_phone || null,

      p_allergies:
        patient.allergies || null,
    }
  )

  // 6. Handle duplicate patient registration

  if (
    error?.code === '23505' &&
    error.message.includes('patients_unique_identity_idx')
  ) {
    return {
      error:
        'A patient with the same name, date of birth and phone number already exists. Please check the patient directory.',
    }
  }

  // 7. Handle other database errors securely

  // 7. Handle other database errors securely

if (error || !data?.length) {
  console.error('Patient registration failed:', {
    code: error?.code,
  })

  return {
    error:
      'Unable to register patient. Please verify the patient directory before retrying.',
  }
}

  // 8. Refresh relevant dashboard pages

  revalidatePath('/dashboard/receptionist')
  revalidatePath('/dashboard/receptionist/patients')
  revalidatePath('/dashboard/admin')
  revalidatePath('/dashboard/admin/patients')

  // 9. Return registration confirmation

  return {
    success: true,
    patient: {
      patient_id: data[0].patient_id,
      patient_mrn: data[0].patient_mrn,
    },
  }
}

// ==========================================
// Patient update result
// ==========================================

export type PatientUpdateResult = {
  success?: boolean
  error?: string
  conflict?: boolean
  patient?: {
    patient_id: string
    patient_mrn: string
    patient_updated_at: string
  }
}

// ==========================================
// Secure patient update
// ==========================================

export async function updatePatientAction(
  formData: FormData
): Promise<PatientUpdateResult> {

  // 1. Verify authentication

  const user = await getCurrentUser()

  if (!user) {
    return {
      error: 'Please sign in to update a patient.',
    }
  }

  // 2. Verify authorization

  if (!PERMISSIONS.canWritePatients.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to update patients.',
    }
  }

  // 3. Validate patient ID

  const patientId = formData.get('patient_id')

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  if (
    typeof patientId !== 'string' ||
    !uuidPattern.test(patientId)
  ) {
    return {
      error: 'Invalid patient record.',
    }
  }

  // 4. Validate original record timestamp

  const expectedUpdatedAt = formData.get(
    'expected_updated_at'
  )

  if (
    typeof expectedUpdatedAt !== 'string' ||
    expectedUpdatedAt.length > 64 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      expectedUpdatedAt
    ) ||
    !Number.isFinite(Date.parse(expectedUpdatedAt))
  ) {
    return {
      error: 'Invalid record version. Reload the patient details.',
    }
  }

  // 5. Validate editable patient fields

  const parsed = patientSchema.safeParse({
    full_name: formData.get('full_name'),
    date_of_birth: formData.get('date_of_birth'),
    gender: formData.get('gender'),
    phone: formData.get('phone'),
    blood_group: formData.get('blood_group') ?? '',
    email: formData.get('email') ?? '',
    address: formData.get('address') ?? '',
    emergency_contact_name:
      formData.get('emergency_contact_name') ?? '',
    emergency_contact_phone:
      formData.get('emergency_contact_phone') ?? '',
    allergies: formData.get('allergies') ?? '',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid patient information.',
    }
  }

  const patient = parsed.data

  // 6. Execute secure database RPC

  const supabase = await createClient()

  const { data, error } = await supabase.rpc(
    'update_patient',
    {
      p_patient_id: patientId,
      p_expected_updated_at: expectedUpdatedAt,
      p_full_name: patient.full_name,
      p_date_of_birth: patient.date_of_birth,
      p_gender: patient.gender,
      p_phone: patient.phone,
      p_blood_group: patient.blood_group || null,
      p_email: patient.email || null,
      p_address: patient.address || null,
      p_emergency_contact_name:
        patient.emergency_contact_name || null,
      p_emergency_contact_phone:
        patient.emergency_contact_phone || null,
      p_allergies: patient.allergies || null,
    }
  )

  // 7. Handle database errors safely

  if (error) {

    // Prevent editing a patient into a duplicate identity

    if (
      error.code === '23505' &&
      error.message.includes('patients_unique_identity_idx')
    ) {
      return {
        error:
          'Another patient already exists with the same name, date of birth and phone number. Please verify the patient details.',
      }
    }

    // Prevent stale record overwrites

    if (error.code === '40001') {
      return {
        conflict: true,
        error:
          'The patient record has changed since you opened it. Reload the latest information before editing again.',
      }
    }

    // Handle unauthorized access

    if (error.code === '42501') {
      return {
        error: 'You do not have permission to update patients.',
      }
    }

    // Handle missing patient record

    if (error.code === 'P0002') {
      return {
        error: 'Patient record not found.',
      }
    }

    console.error('Patient update failed.')

    return {
      error:
        'Unable to update patient. Verify the latest patient details before retrying.',
    }
  }

  if (!data?.length) {
    return {
      error:
        'Unable to confirm the update. Reload the patient details before retrying.',
    }
  }

  // 8. Refresh affected pages

  revalidatePath('/dashboard/receptionist')
  revalidatePath('/dashboard/receptionist/patients')
  revalidatePath(
    `/dashboard/receptionist/patients/${patientId}`
  )
  revalidatePath(
    `/dashboard/receptionist/patients/${patientId}/edit`
  )
  revalidatePath('/dashboard/admin')
  revalidatePath('/dashboard/admin/patients')

  // 9. Return successful update

  return {
    success: true,
    patient: {
      patient_id: data[0].patient_id,
      patient_mrn: data[0].patient_mrn,
      patient_updated_at: data[0].patient_updated_at,
    },
  }
}
