import type { EmergencyPriority } from './emf-types'

// ─── Preview-Only Fulfillment Modes & Item Categories ─────────────────────────
// NOTE: public.emergency_requests does not currently store fulfillment_mode,
// item_category, equipment_id, partner_store_id, or hopping operational states.
// All types below are explicitly preview-only until coordinated in future migrations.

export type EmergencyFulfillmentMode =
  | 'NEARBY_STORE_PICKUP'
  | 'HOSPITAL_PROCUREMENT'

export type EmergencyItemCategory =
  | 'MEDICINE'
  | 'MEDICAL_EQUIPMENT'
  | 'MEDICAL_SUPPLIES'

export type PreviewEmfOperationalStatus =
  | 'SEARCHING'
  | 'AWAITING_STORE_RESPONSE'
  | 'ACCEPTED'
  | 'PACKING'
  | 'READY_FOR_PICKUP'
  | 'COLLECTED'
  | 'UNRESOLVED'
  | 'CANCELLED'

export type PartnerStoreAttemptResult =
  | 'PENDING_RESPONSE'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'INSUFFICIENT_STOCK'
  | 'TIMED_OUT'
  | 'CANCELLED'

// ─── Configurable Fictional Hospital Location & Catalog ───────────────────────

export type PreviewHospitalLocation = {
  name: string
  address: string
  latitude: number
  longitude: number
  default_search_radius_km: number
  expanded_search_radius_km: number
  default_response_timeout_seconds: number
}

export type PreviewEquipmentCatalogItem = {
  id: string
  name: string
  category: 'MEDICAL_EQUIPMENT' | 'MEDICAL_SUPPLIES'
  unit: string
  description: string
  requires_prescription: false
  is_active: boolean
}

// ─── Fictional Registered Partner Medical Store Directory ─────────────────────

export type PartnerStoreInventoryItem = {
  /** For MEDICINE: medicine UUID; for equipment/supplies: preview equipment ID. */
  item_key: string
  item_name: string
  category: EmergencyItemCategory
  unit: string
  /** Free unreserved stock available for new requests. */
  available_quantity: number
  /** Stock currently reserved for accepted/packing/ready requests. */
  reserved_quantity: number
  unit_price: number
}

export type PartnerMedicalStore = {
  id: string
  name: string
  address: string
  phone: string
  contact_person: string
  latitude: number
  longitude: number
  is_active: boolean
  is_open_now: boolean
  operating_hours: string
  supported_categories: EmergencyItemCategory[]
  /** Estimated straight-line Haversine distance from fictional hospital (computed). */
  distance_km: number
  inventory: PartnerStoreInventoryItem[]
}

// ─── Store Hopping Attempt History ────────────────────────────────────────────

export type PartnerStoreAttempt = {
  id: string
  request_id: string
  store_id: string
  store_name: string
  /** Straight-line Haversine estimate (NOT driving distance or travel time). */
  distance_km: number
  attempt_number: number
  offered_at: string
  expires_at: string
  responded_at: string | null
  result: PartnerStoreAttemptResult
  reason: string | null
}

// ─── Preview Pickup Notification & Phase 08 Patient Handoff ───────────────────

export type PreviewPickupNotification = {
  id: string
  emergency_request_id: string
  patient_id: string | null
  title: string
  body: string
  created_at: string
  /** Always false in preview — no real SMS, WhatsApp, or email is sent. */
  external_delivery_sent: false
}

export type PickupCollectorType = 'PATIENT' | 'AUTHORIZED_ATTENDANT'

export type PatientPickupHandoff = {
  patient_id: string | null
  patient_name: string | null
  emergency_request_id: string
  request_reference: string
  item_name: string
  item_category: EmergencyItemCategory
  quantity: number
  unit: string
  requires_prescription: boolean
  prescription_verified: boolean
  accepted_store_id: string
  accepted_store_name: string
  store_address: string
  /** Straight-line Haversine estimate in km (not driving distance). */
  estimated_distance_km: number
  store_phone: string
  packing_status: 'NOT_STARTED' | 'PACKING' | 'READY_FOR_PICKUP' | 'COLLECTED'
  pickup_status: PreviewEmfOperationalStatus
  /** Opaque non-clinical collection reference (no sensitive patient details). */
  collection_reference: string
  attendant_name: string | null
  collected_by_type: PickupCollectorType | null
  collected_by_name: string | null
  ready_notification: PreviewPickupNotification | null
}

// ─── Pickup Hopping Metadata Attached to EmergencyRequestDetail ───────────────

export type EmergencyHoppingDetails = {
  fulfillment_mode: EmergencyFulfillmentMode
  item_category: EmergencyItemCategory
  item_key: string
  item_name: string
  item_unit: string
  requires_prescription: boolean
  operational_status: PreviewEmfOperationalStatus
  search_radius_km: number
  expanded_radius_used: boolean
  response_timeout_seconds: number
  /** Active store currently being contacted (at most one at a time). */
  current_store_id: string | null
  current_store_name: string | null
  current_store_distance_km: number | null
  current_offer_expires_at: string | null
  /** Server-calculated remaining seconds (authoritative, >= 0). */
  remaining_response_seconds: number | null
  /** Accepted partner store once confirmed. */
  accepted_store_id: string | null
  accepted_store_name: string | null
  accepted_store_address: string | null
  accepted_store_phone: string | null
  accepted_store_distance_km: number | null
  stock_reserved: boolean
  prescription_verified_for_pickup: boolean
  prescription_verified_at: string | null
  collected_at: string | null
  collected_by_type: PickupCollectorType | null
  collected_by_name: string | null
  patient_name: string | null
  attendant_name: string | null
  patient_id: string | null
  attempts: PartnerStoreAttempt[]
  pickup_handoff: PatientPickupHandoff | null
}

// ─── Mutation Inputs for Smart EMF Hopping & Partner Store Simulator ──────────

export type CreateNearbyPickupRequestInput = {
  item_category: EmergencyItemCategory
  /** For MEDICINE: verified medicine UUID. For equipment/supplies: preview catalog ID. */
  item_key: string
  quantity_needed: number
  priority: EmergencyPriority
  reason: string
  search_radius_km?: number
  response_timeout_seconds?: number
  linked_prescription_id?: string | null
  linked_prescription_item_id?: string | null
  patient_id?: string | null
  attendant_name?: string | null
}

export type PartnerStoreRespondInput = {
  request_id: string
  store_id: string
  decision: 'ACCEPT' | 'REJECT' | 'INSUFFICIENT_STOCK'
  notes?: string | null
}

export type PartnerStoreUpdatePackingInput = {
  request_id: string
  store_id: string
  action:
    | 'START_PACKING'
    | 'RECORD_PRESCRIPTION_VERIFICATION'
    | 'MARK_READY_FOR_PICKUP'
    | 'COMPLETE_COLLECTION'
  /** Recorded by partner pharmacist during acceptance/packing for Rx-required medicines. */
  prescription_verified?: boolean
  /** 6-digit pickup OTP submitted by the patient/attendant at collection time. */
  pickup_otp?: string | null
  /** Recorded at collection time (Patient vs Authorized Attendant). */
  collector_type?: PickupCollectorType | null
  collector_name?: string | null
  notes?: string | null
}

/**
 * Separate, admin-only fictional Patient/Attendant Notification Preview payload.
 * Kept strictly separate from medical store responses so the store UI never
 * receives the expected OTP in its data payload.
 */
export type PatientPickupOtpPreview = {
  request_id: string
  request_reference: string
  collection_reference: string
  item_name: string
  quantity: number
  unit: string
  store_name: string
  store_address: string
  store_phone: string
  attendant_name: string | null
  preview_otp_code: string | null
  otp_expires_at: string | null
  otp_attempts_used: number
  otp_max_attempts: number
  otp_attempts_remaining: number
  is_used: boolean
  is_expired: boolean
  is_locked: boolean
  external_delivery_sent: false
  disclaimer: string
}

export type ExpandEmergencyRadiusInput = {
  request_id: string
  new_radius_km?: number
}

export type PartnerStoreSimulatorOverview = {
  hospital_location: PreviewHospitalLocation
  stores: PartnerMedicalStore[]
  selected_store_id: string
  incoming_offers: {
    request_id: string
    request_reference: string
    item_name: string
    item_category: EmergencyItemCategory
    quantity_needed: number
    unit: string
    priority: EmergencyPriority
    requires_prescription: boolean
    attempt_number: number
    offered_at: string
    expires_at: string
    remaining_response_seconds: number
    store_available_quantity: number
    patient_name?: string | null
    attendant_name?: string | null
  }[]
  active_accepted: {
    request_id: string
    request_reference: string
    item_name: string
    item_category: EmergencyItemCategory
    quantity_needed: number
    unit: string
    priority: EmergencyPriority
    requires_prescription: boolean
    prescription_verified: boolean
    prescription_verified_at: string | null
    operational_status: PreviewEmfOperationalStatus
    collection_reference: string | null
    /** Non-sensitive OTP verification metadata (expected OTP is NEVER included here). */
    otp_expires_at: string | null
    otp_attempts_remaining: number | null
    otp_max_attempts: number | null
    otp_is_expired: boolean
    otp_is_locked: boolean
    patient_name: string | null
    attendant_name: string | null
    updated_at: string
  }[]
  completed_requests: {
    request_id: string
    request_reference: string
    item_name: string
    quantity_needed: number
    unit: string
    requires_prescription: boolean
    prescription_verified: boolean
    patient_name: string | null
    attendant_name: string | null
    collected_by_type: PickupCollectorType | null
    collected_by_name: string | null
    collected_at: string | null
  }[]
}
