import type {
  EmergencyRequest,
  EmergencyRequestEvent,
  EmergencyRequestStatus,
  InventoryBatch,
  StockTransaction,
  Supplier,
  SupplierMedicine,
} from '@/types/database'
import type {
  EmergencyFulfillmentMode,
  EmergencyHoppingDetails,
  EmergencyItemCategory,
  PreviewEmfOperationalStatus,
} from './emf-hopping-types'

export type EmergencyPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

// ─── Preview-Only Supplier Availability Metadata ──────────────────────────────
// NOTE: public.supplier_medicines does not currently store is_active,
// reported_available_quantity, availability_status, or confirmation timestamp.
// These fields are strictly preview-only until coordinated in migration 027+.

export type SupplierAvailabilityStatus = 'MANUAL_REPORTED' | 'CONFIRMED'

export type SupplierMedicineListing = SupplierMedicine & {
  supplier_name: string
  supplier_is_active: boolean
  medicine_name: string
  medicine_brand: string | null
  medicine_strength: string | null
  medicine_form: string
  medicine_unit: string
  medicine_is_active: boolean
  /** Preview-only soft-deactivation flag (preserves historical references). */
  is_active: boolean
  /** Preview-only manually maintained availability (not real-time external API). */
  reported_available_quantity: number
  availability_status: SupplierAvailabilityStatus
  last_availability_confirmed_at: string | null
}

export type SupplierWithCatalog = Supplier & {
  total_listing_count: number
  active_listing_count: number
  listings: SupplierMedicineListing[]
}

export type SupplierSummary = {
  total_suppliers: number
  active_suppliers: number
  inactive_suppliers: number
  total_active_listings: number
}

export type SupplierListFilters = {
  search?: string
  isActive?: boolean | 'all'
}

// ─── Supplier Mutation Inputs ─────────────────────────────────────────────────

export type CreateSupplierInput = {
  name: string
  contact_person?: string | null
  phone: string
  email?: string | null
  address?: string | null
  license_number?: string | null
}

export type UpdateSupplierInput = CreateSupplierInput & {
  id: string
  is_active?: boolean
}

export type ToggleSupplierStatusInput = {
  id: string
  is_active: boolean
}

export type CreateSupplierListingInput = {
  supplier_id: string
  medicine_id: string
  unit_price: number
  lead_time_days?: number | null
  is_preferred?: boolean
  reported_available_quantity: number
  availability_status?: SupplierAvailabilityStatus
}

export type UpdateSupplierListingInput = {
  id: string
  unit_price: number
  lead_time_days?: number | null
  is_preferred?: boolean
  reported_available_quantity: number
  availability_status?: SupplierAvailabilityStatus
}

export type ToggleSupplierListingStatusInput = {
  id: string
  is_active: boolean
}

// ─── Emergency Medicine Finder Types ──────────────────────────────────────────

export type EmergencyEventType =
  | 'CREATED'
  | 'CONTACTED'
  | 'QUOTED'
  | 'CONFIRMED'
  | 'DISPATCHED'
  | 'RECEIVED'
  | 'REJECTED'
  | 'CANCELLED'

export type EmergencyRequestEventDetail = EmergencyRequestEvent & {
  supplier_name: string | null
  performed_by_name: string
  /** Preview-only workflow transition fields. */
  previous_status: EmergencyRequestStatus | null
  new_status: EmergencyRequestStatus | null
  procurement_reference: string | null
}

export type EmergencySupplierMatch = {
  listing_id: string
  supplier_id: string
  supplier_name: string
  supplier_phone: string
  supplier_contact_person: string | null
  medicine_id: string
  medicine_name: string
  unit_price: number
  lead_time_days: number | null
  is_preferred: boolean
  reported_available_quantity: number
  availability_status: SupplierAvailabilityStatus
  last_availability_confirmed_at: string | null
  meets_full_quantity: boolean
}

export type EmergencyRequestQueueItem = EmergencyRequest & {
  medicine_name: string
  medicine_strength: string | null
  medicine_form: string
  medicine_unit: string
  requested_by_name: string
  remaining_quantity: number
  /** Preview-only fulfillment mode (Nearby Store Pickup vs Hospital Procurement). */
  fulfillment_mode: EmergencyFulfillmentMode
  /** Preview-only item category (Medicine vs Medical Equipment / Supplies). */
  item_category: EmergencyItemCategory
  /** Preview-only operational status for Nearby Store Pickup requests. */
  operational_status: PreviewEmfOperationalStatus | null
  /** Preview-only summary of current/accepted partner store. */
  active_partner_store_name: string | null
  active_partner_store_distance_km: number | null
  attempts_count: number
  /** Preview-only link to originating prescription/item. */
  linked_prescription_id: string | null
  linked_prescription_item_id: string | null
  selected_supplier_id: string | null
  selected_supplier_name: string | null
  matching_supplier_count: number
}

export type EmergencyRequestDetail = EmergencyRequestQueueItem & {
  procurement_reference: string | null
  matching_suppliers: EmergencySupplierMatch[]
  events: EmergencyRequestEventDetail[]
  /** Populated for NEARBY_STORE_PICKUP requests; null for HOSPITAL_PROCUREMENT. */
  hopping: EmergencyHoppingDetails | null
}

export type EmergencyQueueSummary = {
  total_requests: number
  active_unresolved_count: number
  pending_count: number
  accepted_count: number
  partially_fulfilled_count: number
  fulfilled_count: number
  critical_active_count: number
  /** Phase 05C preview counts for Nearby Medical Store Pickup workflow. */
  nearby_pickup_active_count: number
  unresolved_hopping_count: number
}

export type EmergencyQueueFilters = {
  search?: string
  status?: EmergencyRequestStatus | 'all'
  priority?: EmergencyPriority | 'all'
  fulfillmentMode?: EmergencyFulfillmentMode | 'all'
}

// ─── Emergency & Procurement Mutation Inputs ──────────────────────────────────

export type CreateEmergencyRequestInput = {
  medicine_id: string
  quantity_needed: number
  priority: EmergencyPriority
  reason: string
  needed_by?: string | null
  /** Preview-only originating prescription link (revalidated server-side). */
  linked_prescription_id?: string | null
  linked_prescription_item_id?: string | null
}

export type RecordSupplierConfirmationInput = {
  request_id: string
  supplier_id: string
  action: 'CONTACTED' | 'QUOTED' | 'CONFIRMED' | 'REJECTED'
  confirmed_quantity?: number | null
  notes: string
}

export type ReceiveEmergencyProcurementInput = {
  request_id: string
  supplier_id: string
  medicine_id: string
  batch_number: string
  quantity: number
  unit_cost: number
  selling_price: number
  manufacture_date?: string | null
  expiry_date: string
  procurement_reference: string
  notes?: string | null
}

export type CancelEmergencyRequestInput = {
  request_id: string
  notes: string
}

export type ReceiveEmergencyProcurementResult = {
  request: EmergencyRequestDetail
  batch: InventoryBatch
  transaction: StockTransaction
}
