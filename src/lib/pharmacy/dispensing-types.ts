import type {
  PrescriptionItemDetail,
  PrescriptionStatus,
  PrescriptionSummary,
} from '@/types/database'

// ─── Preview-Only Verified Formulation Metadata ───────────────────────────────
// NOTE: public.medicines does NOT currently store administration_route,
// release_mechanism, structured active_ingredients, or verification flags.
// This metadata is strictly preview-only for deterministic alternative matching.

export type ActiveIngredientSpec = {
  ingredient: string
  strength: string
}

export type PreviewFormulationMetadata = {
  medicine_id: string
  active_ingredients: readonly ActiveIngredientSpec[]
  strength: string
  dosage_form: string
  administration_route: string
  release_mechanism: string
  dispensing_unit: string
  is_verified: boolean
}

// ─── FEFO Batch Allocation ────────────────────────────────────────────────────

export type BatchAllocationSlice = {
  batch_id: string
  batch_number: string
  expiry_date: string
  allocated_quantity: number
  available_before: number
  remaining_after: number
  selling_price: number
}

export type FefoAllocationPlan = {
  medicine_id: string
  required_quantity: number
  total_usable_available: number
  allocated_total: number
  shortage_quantity: number
  is_fulfilled: boolean
  slices: BatchAllocationSlice[]
}

// ─── Smart Alternative Finder & Preview Approval ──────────────────────────────

export type PreviewPrescriberApprovalRecord = {
  approval_reference: string
  prescriber_name: string
  approved_for_prescription_id: string
  approved_for_item_id: string
  original_medicine_id: string
  approved_alternative_medicine_id: string
  status: 'PRE_AUTHORIZED_PREVIEW'
  authorized_at: string
  notes: string
}

export type AlternativeMedicineSuggestion = {
  original_medicine_id: string
  original_medicine_name: string
  alternative_medicine_id: string
  alternative_medicine_name: string
  alternative_brand: string | null
  alternative_generic_name: string | null
  alternative_unit: string
  matching_formulation: PreviewFormulationMetadata
  available_usable_quantity: number
  required_quantity: number
  unit_selling_price: number | null
  fefo_preview: FefoAllocationPlan
  reason: string
  requires_professional_verification: true
  preview_prescriber_approval: PreviewPrescriberApprovalRecord | null
}

// ─── Preview-Only Substitution Audit Record ───────────────────────────────────

export type PreviewSubstitutionAuditRecord = {
  id: string
  prescription_id: string
  prescription_item_id: string
  original_medicine_id: string
  original_medicine_name: string
  actual_dispensed_medicine_id: string
  actual_dispensed_medicine_name: string
  quantity: number
  substitution_reason: string
  pharmacist_actor_id: string
  pharmacist_actor_name: string
  approval_reference: string
  approval_status: 'PRE_AUTHORIZED_PREVIEW'
  timestamp: string
  allocated_batches: {
    batch_id: string
    batch_number: string
    quantity: number
  }[]
}

// ─── Read-Only Billing Handoff Contract ───────────────────────────────────────

export type DispensingBillingLineItem = {
  /** Stable deterministic key for duplicate invoice prevention. */
  source_line_reference: string
  prescription_item_id: string
  original_medicine_id: string
  actual_dispensed_medicine_id: string
  actual_dispensed_medicine_name: string
  is_substituted: boolean
  batch_id: string
  batch_number: string
  quantity: number
  unit_selling_price: number
  line_total: number
}

export type DispensingBillingHandoff = {
  /** Stable deterministic source key: DISPENSE:<prescription_id> */
  source_reference: string
  prescription_id: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  dispensed_at: string
  dispensed_by: string
  dispensed_by_name: string
  items: DispensingBillingLineItem[]
  estimated_total: number
}

// ─── Queue & Detail View Models ───────────────────────────────────────────────

export type DispensingStockReadiness =
  | 'READY'
  | 'ALTERNATIVE_AVAILABLE'
  | 'SHORTAGE'
  | 'DISPENSED'
  | 'CANCELLED'

/**
 * Preview-only operational packing workflow state.
 * Kept strictly separate from persistent public.prescription_status.
 */
export type PreviewPackingStatus =
  | 'NEW_PRESCRIPTION'
  | 'PACKING'
  | 'READY_FOR_COLLECTION'
  | 'DISPENSED'

export type PreviewPrescriptionNotification = {
  id: string
  prescription_id: string
  dedupe_key: string
  title: string
  body: string
  type: 'INFO' | 'WARNING' | 'ALERT' | 'SUCCESS'
  is_read: boolean
  created_at: string
}

export type DispensingQueueFilters = {
  search?: string
  status?: PrescriptionStatus | 'all'
  date?: string
}

export type DispensingQueueSummary = {
  total_prescriptions: number
  pending_prescriptions: number
  ready_to_dispense_count: number
  shortage_prescriptions_count: number
  dispensed_prescriptions: number
  cancelled_prescriptions: number
}

export type DispensingPrescriptionQueueItem = PrescriptionSummary & {
  stock_readiness: DispensingStockReadiness
  shortage_item_count: number
  alternative_eligible_count: number
  has_substitution_audit: boolean
  /** Preview-only operational packing status (separate from persistent prescription_status). */
  packing_status: PreviewPackingStatus
  packed_by_id: string | null
  packed_by_name: string | null
  packing_started_at: string | null
  packing_completed_at: string | null
  /** Preview-only optional attendant name (not currently stored in prescriptions table). */
  attendant_name: string | null
}

export type DispensingItemEvaluation = PrescriptionItemDetail & {
  medicine_is_active: boolean
  available_usable_stock: number
  expired_stock: number
  shortage_quantity: number
  fefo_plan: FefoAllocationPlan
  alternatives: AlternativeMedicineSuggestion[]
  needs_emf_escalation: boolean
  /** Preview-only ID of an active unresolved emergency request linked to this item. */
  active_emergency_request_id: string | null
  substitution_audit: PreviewSubstitutionAuditRecord | null
}

export type DispensingPrescriptionDetail = {
  prescription: PrescriptionSummary
  items: DispensingItemEvaluation[]
  stock_readiness: DispensingStockReadiness
  can_dispense_as_prescribed: boolean
  packing_status: PreviewPackingStatus
  packed_by_id: string | null
  packed_by_name: string | null
  packing_started_at: string | null
  packing_completed_at: string | null
  attendant_name: string | null
  substitution_audits: PreviewSubstitutionAuditRecord[]
  billing_handoff: DispensingBillingHandoff | null
}

// ─── Dispense Mutation Input & Result ─────────────────────────────────────────

export type DispenseSubstitutionSelectionInput = {
  prescription_item_id: string
  alternative_medicine_id: string
  pharmacist_verified: boolean
  approval_reference: string
  substitution_reason: string
}

export type DispensePrescriptionInput = {
  prescription_id: string
  substitutions?: DispenseSubstitutionSelectionInput[]
}

export type DispensePrescriptionResult = {
  prescription: PrescriptionSummary
  transaction_ids: string[]
  substitution_audits: PreviewSubstitutionAuditRecord[]
  billing_handoff: DispensingBillingHandoff
}
