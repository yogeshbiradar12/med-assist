'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  appointmentSchema,
  updateAppointmentStatusSchema,
} from '@/lib/validations'
import type { AppointmentStatus, UserRole } from '@/types/database'
import { buildISTTimestamp } from './utils'

// ─── Result Types ─────────────────────────────────────────────────────────────

export type BookAppointmentResult = {
  success?: boolean
  error?: string
  appointmentId?: string
}

export type UpdateAppointmentStatusResult = {
  success?: boolean
  error?: string
  appointmentId?: string
  status?: AppointmentStatus
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const RECEPTIONIST_ALLOWED_STATUSES: AppointmentStatus[] = [
  'CONFIRMED',
  'CANCELLED',
  'NO_SHOW',
]

const DOCTOR_ALLOWED_STATUSES: AppointmentStatus[] = [
  'IN_PROGRESS',
  'COMPLETED',
]

const STATUS_UPDATE_ROLES: UserRole[] = ['ADMIN', 'RECEPTIONIST', 'DOCTOR']

function revalidateAppointmentViews() {
  revalidatePath('/dashboard/receptionist')
  revalidatePath('/dashboard/receptionist/appointments')
  revalidatePath('/dashboard/receptionist/appointments/new')
  revalidatePath('/dashboard/doctor')
  revalidatePath('/dashboard/doctor/appointments')
  revalidatePath('/dashboard/patient')
  revalidatePath('/dashboard/patient/appointments')
}

function mapBookingError(error: { code?: string; message?: string }): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    return 'You do not have permission to book appointments.'
  }

  if (
    error.code === '23505' ||
    message.includes('already has an appointment at this time')
  ) {
    return 'This doctor or patient already has an appointment at the selected time. Please choose another slot.'
  }

  if (message.includes('Appointment must be scheduled in the future')) {
    return 'Appointments must be scheduled for a future date and time (IST).'
  }

  if (message.includes('Selected time is outside doctor availability')) {
    return 'The selected time is outside the doctor’s active 30-minute schedule.'
  }

  if (message.includes('Doctor appointment capacity reached')) {
    return 'This doctor has reached maximum appointment capacity for the selected session.'
  }

  if (message.includes('Doctor is unavailable or has no department')) {
    return 'The selected doctor is currently unavailable or not assigned to an active department.'
  }

  if (message.includes('Patient not found')) {
    return 'The selected patient record could not be found.'
  }

  if (message.includes('Appointment reason is too long')) {
    return 'Consultation reason cannot exceed 500 characters.'
  }

  return 'Unable to book the appointment. Please verify the selected slot and try again.'
}

function mapStatusUpdateError(error: {
  code?: string
  message?: string
}): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    return 'You do not have permission to perform this status update.'
  }

  if (error.code === 'P0002' || message.includes('Appointment not found')) {
    return 'Appointment not found or not assigned to your queue.'
  }

  if (message.includes('Invalid appointment status transition')) {
    return 'This status change is not permitted for the current appointment state.'
  }

  if (message.includes('Appointment time has not arrived')) {
    return 'This action can only be performed once the scheduled appointment time has arrived.'
  }

  if (message.includes('Complete the clinical consultation encounter')) {
    return 'Complete the clinical consultation encounter before marking this appointment completed.'
  }

  if (message.includes('Invalid appointment status')) {
    return 'Selected appointment status is invalid.'
  }

  return 'Unable to update appointment status. Please refresh and try again.'
}

// ─── Book Appointment Action ──────────────────────────────────────────────────

export async function bookAppointmentAction(
  formData: FormData
): Promise<BookAppointmentResult> {
  // 1. Verify authenticated and active user
  const user = await getCurrentUser()

  if (!user) {
    return {
      error: 'Please sign in to book an appointment.',
    }
  }

  // 2. Verify role authorization
  if (!PERMISSIONS.canManageAppointments.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to book appointments.',
    }
  }

  // 3. Validate form input
  const parsed = appointmentSchema.safeParse({
    patient_id: formData.get('patient_id'),
    doctor_id: formData.get('doctor_id'),
    appointment_date: formData.get('appointment_date'),
    slot_time: formData.get('slot_time'),
    reason: formData.get('reason') ?? '',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please complete all required appointment fields.',
    }
  }

  const { patient_id, doctor_id, appointment_date, slot_time, reason } =
    parsed.data

  // 4. Convert Asia/Kolkata date & time to ISO timestamp with +05:30 offset
  const scheduledAt = buildISTTimestamp(appointment_date, slot_time)

  if (!scheduledAt) {
    return {
      error: 'Please choose a valid appointment date and schedule slot.',
    }
  }

  if (Date.parse(scheduledAt) <= Date.now()) {
    return {
      error: 'Appointments must be scheduled for a future date and time (IST).',
    }
  }

  // 5. Execute secure database RPC
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('book_appointment', {
    p_patient_id: patient_id,
    p_doctor_id: doctor_id,
    p_scheduled_at: scheduledAt,
    p_reason: reason?.trim() ? reason.trim() : null,
  })

  if (error || !data) {
    if (error) {
      console.error('Appointment booking failed:', {
        code: error.code,
      })
      return {
        error: mapBookingError(error),
      }
    }

    return {
      error: 'Unable to confirm appointment booking. Please check the appointments list.',
    }
  }

  // 6. Revalidate affected pages
  revalidateAppointmentViews()

  return {
    success: true,
    appointmentId: data,
  }
}

// ─── Update Appointment Status Action ─────────────────────────────────────────

export async function updateAppointmentStatusAction(input: {
  appointmentId: string
  status: AppointmentStatus
}): Promise<UpdateAppointmentStatusResult> {
  // 1. Verify authentication
  const user = await getCurrentUser()

  if (!user) {
    return {
      error: 'Please sign in to update appointment status.',
    }
  }

  // 2. Verify role authorization
  if (!STATUS_UPDATE_ROLES.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to update appointments.',
    }
  }

  // 3. Validate input
  const parsed = updateAppointmentStatusSchema.safeParse({
    appointment_id: input.appointmentId,
    status: input.status,
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Invalid appointment status update.',
    }
  }

  const { appointment_id, status } = parsed.data

  // 4. Enforce role-specific status transitions before RPC call
  if (
    user.profile.role === 'RECEPTIONIST' &&
    !RECEPTIONIST_ALLOWED_STATUSES.includes(status)
  ) {
    return {
      error: 'Receptionists can only confirm, cancel, or mark appointments as no-show.',
    }
  }

  if (
    user.profile.role === 'DOCTOR' &&
    !DOCTOR_ALLOWED_STATUSES.includes(status)
  ) {
    return {
      error: 'Doctors can only start consultations or complete appointments.',
    }
  }

  // 5. Execute secure database RPC
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('update_appointment_status', {
    p_appointment_id: appointment_id,
    p_status: status,
  })

  if (error || !data) {
    if (error) {
      console.error('Appointment status update failed:', {
        code: error.code,
      })
      return {
        error: mapStatusUpdateError(error),
      }
    }

    return {
      error: 'Unable to confirm the status change. Please refresh the page.',
    }
  }

  // 6. Revalidate affected pages
  revalidateAppointmentViews()

  return {
    success: true,
    appointmentId: data,
    status,
  }
}
