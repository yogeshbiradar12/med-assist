import type { InvoiceStatus, PaymentMethod, PrescriptionStatus } from '@/types/database'
import type { PreviewPackingStatus } from '@/lib/pharmacy/dispensing-types'
import type {
  EmergencyItemCategory,
  PickupCollectorType,
  PreviewEmfOperationalStatus,
} from '@/lib/pharmacy/emf-hopping-types'
import type { PatientBillingInvoiceView } from '@/lib/billing/types'

export type PreviewFictionalPatientOption = {
  patient_id: string
  full_name: string
  mrn: string
}

// ─── Read-Only Patient Pharmacy & Prescription Views ──────────────────────────

export type PatientPrescriptionItemView = {
  item_id: string
  medicine_name: string
  generic_name: string | null
  strength: string | null
  form: string
  quantity: number
  unit: string
  dosage: string
  frequency: string
  duration_days: number
  instructions: string | null
  /** Populated only if an approved generic substitution was dispensed. */
  approved_alternative_name: string | null
  has_shortage: boolean
  shortage_quantity: number
  linked_emergency_request_id: string | null
  linked_emergency_status: PreviewEmfOperationalStatus | null
}

export type PatientPrescriptionView = {
  prescription_id: string
  prescription_reference: string
  created_at: string
  status: PrescriptionStatus
  packing_status: PreviewPackingStatus
  hospital_collection_ready: boolean
  doctor_name: string
  department_name: string
  attendant_name: string | null
  dispensed_at: string | null
  items: PatientPrescriptionItemView[]
}

// ─── Read-Only Patient Emergency Medicine Pickup & Authorized OTP ─────────────

export type PatientPickupOtpBlock = {
  /** Shown ONLY when authorized, active, unexpired, unlocked, and unused. */
  code: string | null
  expires_at: string | null
  attempts_remaining: number
  max_attempts: number
  is_used: boolean
  is_expired: boolean
  is_locked: boolean
  /** Always false in preview — no real SMS, WhatsApp, or email sent. */
  external_delivery_sent: false
}

export type PatientEmergencyPickupView = {
  emergency_request_id: string
  request_reference: string
  item_name: string
  item_category: EmergencyItemCategory
  quantity: number
  unit: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  operational_status: PreviewEmfOperationalStatus
  accepted_store_name: string | null
  store_address: string | null
  store_phone: string | null
  /** Straight-line Haversine estimate from hospital in km (not driving distance). */
  estimated_distance_km: number | null
  collection_reference: string | null
  patient_name: string | null
  attendant_name: string | null
  collected_by_type: PickupCollectorType | null
  collected_by_name: string | null
  collected_at: string | null
  created_at: string
  updated_at: string
  otp: PatientPickupOtpBlock | null
}

// ─── Read-Only Patient Billing & Payments Views ───────────────────────────────

export type PatientBillingSummaryView = {
  total_invoices: number
  paid_invoices_count: number
  outstanding_invoices_count: number
  total_invoiced: number
  total_paid: number
  outstanding_balance: number
}

export type PatientPaymentHistoryItem = {
  payment_id: string
  invoice_id: string
  invoice_number: string
  amount: number
  payment_method: PaymentMethod
  reference_number: string | null
  paid_at: string
}

// ─── Patient-Safe Preview Notifications ───────────────────────────────────────

export type PatientNotificationCategory =
  | 'PRESCRIPTION_RECEIVED'
  | 'MEDICINES_READY'
  | 'EMERGENCY_ACCEPTED'
  | 'EMERGENCY_READY'
  | 'INVOICE_GENERATED'
  | 'PAYMENT_RECORDED'

export type PatientSafeNotification = {
  id: string
  category: PatientNotificationCategory
  title: string
  body: string
  created_at: string
  tab: 'pharmacy' | 'emergency' | 'invoices' | 'payments'
  is_preview: true
  external_delivery_sent: false
}

// ─── Complete Patient Portal Snapshot (Single Verified Patient Only) ──────────

export type PatientPortalSnapshot = {
  patient: PreviewFictionalPatientOption
  prescriptions: PatientPrescriptionView[]
  emergency_pickups: PatientEmergencyPickupView[]
  billing_summary: PatientBillingSummaryView
  invoices: PatientBillingInvoiceView[]
  payments: PatientPaymentHistoryItem[]
  notifications: PatientSafeNotification[]
  /** Summary counters for overview cards. */
  active_prescriptions_count: number
  ready_for_collection_count: number
  active_emergency_pickups_count: number
}

export type PatientPortalTab =
  | 'overview'
  | 'pharmacy'
  | 'emergency'
  | 'invoices'
  | 'payments'

export type PatientInvoiceStatusBadgeType = InvoiceStatus
