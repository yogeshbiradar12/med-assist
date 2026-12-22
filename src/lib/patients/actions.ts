'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { patientSchema } from '@/lib/validations'

// Patient registration result

export type PatientRegistrationResult = {
  success?: boolean
  error?: string
  patient?: {
    patient_id: string
    patient_mrn: string
  }
}

// Secure patient registration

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

  // 6. Handle database errors securely

  if (error || !data?.length) {
    console.error('Patient registration failed.')

    return {
      error:
        'Unable to register patient. Please verify the patient directory before retrying.',
    }
  }

  // 7. Refresh relevant dashboard pages

  revalidatePath('/dashboard/receptionist')
  revalidatePath('/dashboard/receptionist/patients')
  revalidatePath('/dashboard/admin')
  revalidatePath('/dashboard/admin/patients')

  // 8. Return registration confirmation

  return {
    success: true,
    patient: {
      patient_id: data[0].patient_id,
      patient_mrn: data[0].patient_mrn,
    },
  }
}