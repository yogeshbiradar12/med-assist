import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { PatientBillingInvoiceView } from '@/lib/billing/types'

export type LivePatientPrescriptionItem = {
  item_id: string
  medicine_name: string
  strength: string | null
  form: string
  quantity: number
  dosage: string
  frequency: string
  duration_days: number
  external_fulfilled_quantity: number
  dispensed_medicine_name: string | null
  is_substituted: boolean
}

export type LivePatientPrescriptionView = {
  prescription_id: string
  status: string
  packing_status: string
  doctor_name: string
  created_at: string
  dispensed_at: string | null
  otp_verified_at?: string | null
  collected_at?: string | null
  collected_by_type?: 'PATIENT' | 'AUTHORIZED_ATTENDANT' | null
  collected_by_name?: string | null
  invoice_id?: string | null
  invoice_number?: string | null
  invoice_status?: string | null
  invoice_total?: number | null
  invoice_amount_paid?: number | null
  invoice_outstanding_balance?: number | null
  items: LivePatientPrescriptionItem[]
}

export type LivePatientEmfPickupView = {
  emergency_request_id: string
  collection_reference: string | null
  item_name: string
  item_category: string
  quantity: number
  unit: string
  requires_prescription: boolean
  prescription_verified: boolean
  pickup_status: string | null
  accepted_store_name: string | null
  store_address: string | null
  store_phone: string | null
  attendant_name: string | null
  collected_at: string | null
  collected_by_type: string | null
  collected_by_name: string | null
  otp_expires_at: string | null
  otp_attempts_used: number
  otp_max_attempts: number
  otp_is_used: boolean
}

type DynamicRpc = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>
}

/**
 * Fetches live patient-scoped pharmacy, EMF pickup, and billing views.
 * Identity is derived strictly from auth.uid() inside PostgreSQL RPCs —
 * never trusts a client-supplied patient_id.
 */
export async function getLivePatientPharmacyAndBillingData(): Promise<{
  prescriptions: LivePatientPrescriptionView[]
  emfPickups: LivePatientEmfPickupView[]
  invoices: PatientBillingInvoiceView[]
}> {
  const supabase = await createClient()
  const rpc = supabase as unknown as DynamicRpc

  const [rxRes, emfRes, invRes] = await Promise.all([
    rpc.rpc('get_patient_pharmacy_prescriptions'),
    rpc.rpc('get_patient_emf_pickups'),
    rpc.rpc('get_patient_billing_invoices'),
  ])

  return {
    prescriptions: ((rxRes.data ?? []) as LivePatientPrescriptionView[]),
    emfPickups: ((emfRes.data ?? []) as LivePatientEmfPickupView[]),
    invoices: ((invRes.data ?? []) as PatientBillingInvoiceView[]),
  }
}

/**
 * Secure patient-scoped OTP issuance/delivery helper.
 * Generates a fresh 6-digit OTP server-side, stores ONLY its keyed HMAC-SHA256
 * digest via reissue_emf_pickup_otp(), and returns plaintext exclusively to
 * the authenticated linked patient.
 */
export async function issueLivePatientPickupOtp(requestId: string): Promise<{
  otp_code: string
  expires_at: string
}> {
  const supabase = await createClient()
  const rpc = supabase as unknown as DynamicRpc

  const { data, error } = await rpc.rpc('issue_patient_emf_pickup_otp', {
    p_request_id: requestId,
  })
  const payload = data as { otp_code?: string; expires_at?: string } | null
  if (error || !payload?.otp_code || !payload?.expires_at) {
    throw new Error(error?.message ?? 'Unable to issue pickup OTP.')
  }
  return { otp_code: payload.otp_code, expires_at: payload.expires_at }
}
