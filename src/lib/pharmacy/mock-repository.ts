import type {
  EmergencyRequest,
  EmergencyRequestStatus,
  InventoryBatch,
  Medicine,
  StockTransaction,
  Supplier,
} from '@/types/database'
import type {
  CreateNearbyPickupRequestInput,
  EmergencyHoppingDetails,
  ExpandEmergencyRadiusInput,
  PartnerMedicalStore,
  PartnerStoreAttempt,
  PartnerStoreRespondInput,
  PartnerStoreSimulatorOverview,
  PartnerStoreUpdatePackingInput,
  PatientPickupHandoff,
  PatientPickupOtpPreview,
  PreviewPickupNotification,
} from './emf-hopping-types'
import {
  FICTIONAL_HOSPITAL_LOCATION,
  getPreviewEquipmentCatalogItem,
} from './emf-hopping-data'
import {
  buildCollectionReference,
  computeRemainingResponseSeconds,
  generateServerPickupOtp,
  PREVIEW_PICKUP_OTP_EXPIRY_MINUTES,
  PREVIEW_PICKUP_OTP_MAX_ATTEMPTS,
  selectNextNearestEligibleStore,
  verifyPickupOtpHash,
} from './emf-hopping-engine'
import type {
  CancelEmergencyRequestInput,
  CreateEmergencyRequestInput,
  CreateSupplierInput,
  CreateSupplierListingInput,
  EmergencyQueueFilters,
  EmergencyQueueSummary,
  EmergencyRequestDetail,
  EmergencyRequestEventDetail,
  EmergencyRequestQueueItem,
  EmergencySupplierMatch,
  ReceiveEmergencyProcurementInput,
  ReceiveEmergencyProcurementResult,
  RecordSupplierConfirmationInput,
  SupplierListFilters,
  SupplierMedicineListing,
  SupplierSummary,
  SupplierWithCatalog,
  ToggleSupplierListingStatusInput,
  ToggleSupplierStatusInput,
  UpdateSupplierInput,
  UpdateSupplierListingInput,
} from './emf-types'
import type {
  DispensePrescriptionInput,
  DispensePrescriptionResult,
  DispensingBillingHandoff,
  DispensingBillingLineItem,
  DispensingItemEvaluation,
  DispensingPrescriptionDetail,
  DispensingPrescriptionQueueItem,
  DispensingQueueFilters,
  DispensingQueueSummary,
  DispensingStockReadiness,
  PreviewPrescriptionNotification,
  PreviewSubstitutionAuditRecord,
} from './dispensing-types'
import {
  computeFefoAllocation,
  findVerifiedGenericAlternatives,
} from './dispensing-engine'
import type { PharmacyRepository } from './repository'
import type {
  AdjustStockInput,
  BatchListFilters,
  CreateMedicineInput,
  InventoryBatchWithDetails,
  MedicineListFilters,
  MedicineWithStockSummary,
  PharmacyActorContext,
  PharmacyInventorySummary,
  PharmacySupplierOption,
  ReceiveStockInput,
  StockMutationResult,
  StockTransactionFilters,
  StockTransactionWithDetails,
  ToggleMedicineStatusInput,
  UpdateMedicineInput,
} from './types'
import { PharmacyRepositoryError } from './types'
import {
  createInitialMockPharmacyState,
  type MockPharmacyState,
} from './mock-data'
import {
  computeMedicineStockSummary,
  computePharmacyInventorySummary,
  computeSignedStockQuantity,
  diffDaysFromISTDate,
  getBatchExpiryStatus,
  getTodayISTDate,
  isBatchExpired,
  isBatchUsable,
} from './utils'
import {
  adjustStockSchema,
  cancelEmergencyRequestSchema,
  createEmergencyRequestSchema,
  createMedicineSchema,
  createNearbyPickupRequestSchema,
  createSupplierListingSchema,
  createSupplierSchema,
  dispensePrescriptionSchema,
  expandEmergencyRadiusSchema,
  partnerStoreRespondSchema,
  partnerStoreUpdatePackingSchema,
  receiveEmergencyProcurementSchema,
  receiveStockSchema,
  recordSupplierConfirmationSchema,
  toggleMedicineStatusSchema,
  toggleSupplierListingStatusSchema,
  toggleSupplierStatusSchema,
  updateMedicineSchema,
  updateSupplierListingSchema,
  updateSupplierSchema,
  validateNonNegativeStock,
} from './validations'

// ─── Development-Only Fail-Closed Guard ───────────────────────────────────────

export function assertDevelopmentMockMode(): void {
  const env = process.env.NODE_ENV
  if (env !== 'development' && env !== 'test') {
    throw new PharmacyRepositoryError(
      'MOCK_MODE_DISABLED',
      'Pharmacy mock repository is disabled outside development. Configure the live Supabase repository.'
    )
  }

  if (
    process.env.PHARMACY_DATA_SOURCE === 'supabase' ||
    process.env.PHARMACY_MOCK_MODE !== 'true'
  ) {
    throw new PharmacyRepositoryError(
      'MOCK_MODE_DISABLED',
      'Pharmacy mock preview mode is disabled. Set PHARMACY_MOCK_MODE=true in local development to opt in.'
    )
  }
}

function generatePreviewUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const hex = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0')
  return `${hex()}-${hex().slice(0, 4)}-4${hex().slice(0, 3)}-a${hex().slice(0, 3)}-${hex()}${hex().slice(0, 4)}`
}

// ─── Isolated Mock Repository Factory ─────────────────────────────────────────

type MockActorStateEntry = {
  state: MockPharmacyState
  inFlightPrescriptionIds: Set<string>
  inFlightProcurementRequestIds: Set<string>
  inFlightPickupRequestIds: Set<string>
}

export function createMockPharmacyRepository(options?: {
  todayIST?: string
  initialState?: MockPharmacyState
  sharedEntry?: MockActorStateEntry
}): PharmacyRepository {
  assertDevelopmentMockMode()

  const getCurrentISTDate = () => options?.todayIST ?? getTodayISTDate()
  const state: MockPharmacyState = options?.sharedEntry
    ? options.sharedEntry.state
    : options?.initialState
      ? structuredClone(options.initialState)
      : createInitialMockPharmacyState(getCurrentISTDate())

  const inFlightPrescriptionIds =
    options?.sharedEntry?.inFlightPrescriptionIds ?? new Set<string>()
  const inFlightProcurementRequestIds =
    options?.sharedEntry?.inFlightProcurementRequestIds ?? new Set<string>()
  const inFlightPickupRequestIds =
    options?.sharedEntry?.inFlightPickupRequestIds ?? new Set<string>()

  const ACTIVE_EMF_STATUSES = new Set<EmergencyRequestStatus>([
    'PENDING',
    'ACCEPTED',
    'PARTIALLY_FULFILLED',
  ])

  function findActiveEmfRequestForPrescriptionItem(
    prescriptionItemId: string
  ): string | null {
    for (const req of state.emergencyRequests) {
      if (!ACTIVE_EMF_STATUSES.has(req.status)) continue
      const meta = state.emergencyRequestMeta[req.id]
      if (meta?.linked_prescription_item_id === prescriptionItemId) {
        return req.id
      }
    }
    return null
  }

  function enrichSupplierListing(
    listing: MockPharmacyState['supplierListings'][number]
  ): SupplierMedicineListing {
    const supplier = state.suppliers.find((s) => s.id === listing.supplier_id)
    const medicine = state.medicines.find((m) => m.id === listing.medicine_id)
    return {
      ...listing,
      supplier_name: supplier?.name ?? 'Unknown Supplier',
      supplier_is_active: supplier?.is_active ?? false,
      medicine_name: medicine?.name ?? 'Unknown Medicine',
      medicine_brand: medicine?.brand ?? null,
      medicine_strength: medicine?.strength ?? null,
      medicine_form: medicine?.form ?? 'OTHER',
      medicine_unit: medicine?.unit ?? 'units',
      medicine_is_active: medicine?.is_active ?? false,
    }
  }

  function enrichSupplierWithCatalog(supplier: Supplier): SupplierWithCatalog {
    const listings = state.supplierListings
      .filter((l) => l.supplier_id === supplier.id)
      .map(enrichSupplierListing)
      .sort((a, b) => a.medicine_name.localeCompare(b.medicine_name))

    return {
      ...supplier,
      total_listing_count: listings.length,
      active_listing_count: listings.filter((l) => l.is_active).length,
      listings,
    }
  }

  function computeMatchingSuppliersForRequest(
    req: EmergencyRequest
  ): EmergencySupplierMatch[] {
    const remainingQty = Math.max(0, req.quantity_needed - req.quantity_fulfilled)
    const medicine = state.medicines.find((m) => m.id === req.medicine_id)
    if (!medicine) return []

    const matches: EmergencySupplierMatch[] = []
    for (const listing of state.supplierListings) {
      if (!listing.is_active) continue
      if (listing.medicine_id !== req.medicine_id) continue

      const supplier = state.suppliers.find((s) => s.id === listing.supplier_id)
      if (!supplier || !supplier.is_active) continue

      matches.push({
        listing_id: listing.id,
        supplier_id: supplier.id,
        supplier_name: supplier.name,
        supplier_phone: supplier.phone,
        supplier_contact_person: supplier.contact_person,
        medicine_id: medicine.id,
        medicine_name: medicine.name,
        unit_price: listing.unit_price,
        lead_time_days: listing.lead_time_days,
        is_preferred: listing.is_preferred,
        reported_available_quantity: listing.reported_available_quantity,
        availability_status: listing.availability_status,
        last_availability_confirmed_at: listing.last_availability_confirmed_at,
        meets_full_quantity:
          listing.reported_available_quantity >= remainingQty,
      })
    }

    return matches.sort((a, b) => {
      const fullDiff = Number(b.meets_full_quantity) - Number(a.meets_full_quantity)
      if (fullDiff !== 0) return fullDiff
      const prefDiff = Number(b.is_preferred) - Number(a.is_preferred)
      if (prefDiff !== 0) return prefDiff
      return a.unit_price - b.unit_price
    })
  }

  function buildPatientPickupHandoff(
    req: EmergencyRequest,
    hopping: MockPharmacyState['emergencyHoppingMeta'][string]
  ): PatientPickupHandoff | null {
    if (!hopping.accepted_store_id) return null
    const store = state.partnerStores.find(
      (s) => s.id === hopping.accepted_store_id
    )
    if (!store) return null

    const packingStatus: PatientPickupHandoff['packing_status'] =
      hopping.operational_status === 'COLLECTED'
        ? 'COLLECTED'
        : hopping.operational_status === 'READY_FOR_PICKUP'
          ? 'READY_FOR_PICKUP'
          : hopping.operational_status === 'PACKING'
            ? 'PACKING'
            : 'NOT_STARTED'

    const readyNotification =
      state.previewPickupNotifications.find(
        (n) => n.emergency_request_id === req.id
      ) ?? null

    return {
      patient_id: hopping.patient_id,
      patient_name: hopping.patient_name,
      emergency_request_id: req.id,
      request_reference: `EMF-${req.id.slice(0, 8).toUpperCase()}`,
      item_name: hopping.item_name,
      item_category: hopping.item_category,
      quantity: req.quantity_needed,
      unit: hopping.item_unit,
      requires_prescription: hopping.requires_prescription,
      prescription_verified: hopping.prescription_verified_for_pickup,
      accepted_store_id: store.id,
      accepted_store_name: store.name,
      store_address: store.address,
      estimated_distance_km: store.distance_km,
      store_phone: store.phone,
      packing_status: packingStatus,
      pickup_status: hopping.operational_status,
      collection_reference: buildCollectionReference(req.id),
      attendant_name: hopping.attendant_name,
      collected_by_type: hopping.collected_by_type,
      collected_by_name: hopping.collected_by_name,
      ready_notification: readyNotification ? { ...readyNotification } : null,
    }
  }

  function buildHoppingDetails(
    req: EmergencyRequest,
    nowMs: number = Date.now()
  ): EmergencyHoppingDetails | null {
    const hopping = state.emergencyHoppingMeta[req.id]
    if (!hopping) return null

    const currentStore = hopping.current_store_id
      ? state.partnerStores.find((s) => s.id === hopping.current_store_id)
      : null
    const acceptedStore = hopping.accepted_store_id
      ? state.partnerStores.find((s) => s.id === hopping.accepted_store_id)
      : null

    const remainingSeconds =
      hopping.operational_status === 'AWAITING_STORE_RESPONSE'
        ? computeRemainingResponseSeconds(
            hopping.current_offer_expires_at,
            nowMs
          )
        : null

    return {
      fulfillment_mode: hopping.fulfillment_mode,
      item_category: hopping.item_category,
      item_key: hopping.item_key,
      item_name: hopping.item_name,
      item_unit: hopping.item_unit,
      requires_prescription: hopping.requires_prescription,
      operational_status: hopping.operational_status,
      search_radius_km: hopping.search_radius_km,
      expanded_radius_used: hopping.expanded_radius_used,
      response_timeout_seconds: hopping.response_timeout_seconds,
      current_store_id: hopping.current_store_id,
      current_store_name: currentStore?.name ?? null,
      current_store_distance_km: currentStore?.distance_km ?? null,
      current_offer_expires_at: hopping.current_offer_expires_at,
      remaining_response_seconds: remainingSeconds,
      accepted_store_id: hopping.accepted_store_id,
      accepted_store_name: acceptedStore?.name ?? null,
      accepted_store_address: acceptedStore?.address ?? null,
      accepted_store_phone: acceptedStore?.phone ?? null,
      accepted_store_distance_km: acceptedStore?.distance_km ?? null,
      stock_reserved: hopping.stock_reserved,
      prescription_verified_for_pickup:
        hopping.prescription_verified_for_pickup,
      prescription_verified_at: hopping.prescription_verified_at,
      collected_at: hopping.collected_at,
      collected_by_type: hopping.collected_by_type,
      collected_by_name: hopping.collected_by_name,
      patient_name: hopping.patient_name,
      attendant_name: hopping.attendant_name,
      patient_id: hopping.patient_id,
      attempts: hopping.attempts.map((a) => ({ ...a })),
      pickup_handoff: buildPatientPickupHandoff(req, hopping),
    }
  }

  function dispatchNextNearestStore(
    req: EmergencyRequest,
    hopping: MockPharmacyState['emergencyHoppingMeta'][string],
    actorId: string,
    nowMs: number
  ): void {
    const attemptedIds = new Set(hopping.attempts.map((a) => a.store_id))
    const nextStore = selectNextNearestEligibleStore({
      stores: state.partnerStores,
      itemCategory: hopping.item_category,
      searchRadiusKm: hopping.search_radius_km,
      attemptedStoreIds: attemptedIds,
    })

    const nowIso = new Date(nowMs).toISOString()

    if (!nextStore) {
      hopping.current_store_id = null
      hopping.current_offer_expires_at = null
      hopping.operational_status = 'UNRESOLVED'
      req.updated_at = nowIso
      state.emergencyEvents.push({
        id: generatePreviewUuid(),
        request_id: req.id,
        supplier_id: null,
        event_type: 'REJECTED',
        quantity: null,
        notes: `All eligible partner medical stores within ${hopping.search_radius_km} km have been attempted without fulfillment. Staff escalation or expanded-radius search available.`,
        performed_by: actorId,
        created_at: nowIso,
        previous_status: req.status,
        new_status: req.status,
        procurement_reference: null,
      })
      return
    }

    const expiresAtIso = new Date(
      nowMs + hopping.response_timeout_seconds * 1000
    ).toISOString()
    const attemptNumber = hopping.attempts.length + 1

    const attempt: PartnerStoreAttempt = {
      id: generatePreviewUuid(),
      request_id: req.id,
      store_id: nextStore.id,
      store_name: nextStore.name,
      distance_km: nextStore.distance_km,
      attempt_number: attemptNumber,
      offered_at: nowIso,
      expires_at: expiresAtIso,
      responded_at: null,
      result: 'PENDING_RESPONSE',
      reason: null,
    }

    hopping.attempts.push(attempt)
    hopping.current_store_id = nextStore.id
    hopping.current_offer_expires_at = expiresAtIso
    hopping.operational_status = 'AWAITING_STORE_RESPONSE'
    req.updated_at = nowIso

    state.emergencyEvents.push({
      id: generatePreviewUuid(),
      request_id: req.id,
      supplier_id: null,
      event_type: 'CONTACTED',
      quantity: req.quantity_needed,
      notes: `Hop #${attemptNumber}: Automatically dispatched to ${nextStore.name} (${nextStore.distance_km} km straight-line estimate). Response window: ${hopping.response_timeout_seconds}s.`,
      performed_by: actorId,
      created_at: nowIso,
      previous_status: req.status,
      new_status: req.status,
      procurement_reference: null,
    })
  }

  function reconcileSingleRequestTimeout(
    req: EmergencyRequest,
    nowMs: number,
    actorId: string = req.requested_by
  ): boolean {
    const hopping = state.emergencyHoppingMeta[req.id]
    if (!hopping) return false
    if (
      hopping.operational_status !== 'AWAITING_STORE_RESPONSE' ||
      !hopping.current_store_id ||
      !hopping.current_offer_expires_at
    ) {
      return false
    }

    const expiresMs = Date.parse(hopping.current_offer_expires_at)
    if (Number.isNaN(expiresMs) || nowMs < expiresMs) {
      return false
    }

    const activeAttempt = hopping.attempts.find(
      (a) =>
        a.store_id === hopping.current_store_id &&
        a.result === 'PENDING_RESPONSE'
    )
    if (!activeAttempt) {
      return false
    }

    const nowIso = new Date(nowMs).toISOString()
    activeAttempt.result = 'TIMED_OUT'
    activeAttempt.responded_at = nowIso
    activeAttempt.reason =
      'Offer expired without partner store response (server-authoritative timeout).'

    state.emergencyEvents.push({
      id: generatePreviewUuid(),
      request_id: req.id,
      supplier_id: null,
      event_type: 'REJECTED',
      quantity: null,
      notes: `Hop #${activeAttempt.attempt_number} timed out at ${activeAttempt.store_name} (${activeAttempt.distance_km} km). Automatically advancing to next nearest eligible store.`,
      performed_by: actorId,
      created_at: nowIso,
      previous_status: req.status,
      new_status: req.status,
      procurement_reference: null,
    })

    dispatchNextNearestStore(req, hopping, actorId, nowMs)
    return true
  }

  function releasePartnerStoreReservation(
    req: EmergencyRequest,
    hopping: MockPharmacyState['emergencyHoppingMeta'][string]
  ): void {
    if (!hopping.stock_reserved || !hopping.accepted_store_id) return
    if (hopping.collected_at) return

    const store = state.partnerStores.find(
      (s) => s.id === hopping.accepted_store_id
    )
    if (!store) return
    const invItem = store.inventory.find((i) => i.item_key === hopping.item_key)
    if (invItem) {
      const releaseQty = Math.min(invItem.reserved_quantity, req.quantity_needed)
      invItem.reserved_quantity -= releaseQty
      invItem.available_quantity += releaseQty
    }
    hopping.stock_reserved = false
  }

  function enrichEmergencyRequest(
    req: EmergencyRequest,
    nowMs: number = Date.now()
  ): EmergencyRequestDetail {
    const medicine = state.medicines.find((m) => m.id === req.medicine_id)
    const meta = state.emergencyRequestMeta[req.id] ?? {
      linked_prescription_id: null,
      linked_prescription_item_id: null,
      selected_supplier_id: null,
      procurement_reference: null,
    }
    const hopping = buildHoppingDetails(req, nowMs)
    const selectedSupplier = meta.selected_supplier_id
      ? state.suppliers.find((s) => s.id === meta.selected_supplier_id)
      : null
    const matchingSuppliers =
      hopping?.fulfillment_mode === 'NEARBY_STORE_PICKUP'
        ? []
        : computeMatchingSuppliersForRequest(req)
    const events: EmergencyRequestEventDetail[] = state.emergencyEvents
      .map((evt, index) => ({ evt, index }))
      .filter(({ evt }) => evt.request_id === req.id)
      .sort((a, b) => {
        const diff =
          Date.parse(b.evt.created_at) - Date.parse(a.evt.created_at)
        return diff !== 0 ? diff : b.index - a.index
      })
      .map(({ evt }) => {
        const sup = evt.supplier_id
          ? state.suppliers.find((s) => s.id === evt.supplier_id)
          : null
        return {
          ...evt,
          supplier_name: sup?.name ?? null,
          performed_by_name:
            state.actorNames[evt.performed_by] ?? 'Pharmacy Staff',
        }
      })

    const itemName = hopping
      ? hopping.item_name
      : (medicine?.name ?? 'Unknown Medicine')
    const itemUnit = hopping ? hopping.item_unit : (medicine?.unit ?? 'units')
    const itemForm =
      hopping && hopping.item_category !== 'MEDICINE'
        ? hopping.item_category.replace('_', ' ')
        : (medicine?.form ?? 'OTHER')

    return {
      ...req,
      medicine_name: itemName,
      medicine_strength:
        hopping && hopping.item_category !== 'MEDICINE'
          ? null
          : (medicine?.strength ?? null),
      medicine_form: itemForm,
      medicine_unit: itemUnit,
      requested_by_name: state.actorNames[req.requested_by] ?? 'Pharmacy Staff',
      remaining_quantity: Math.max(0, req.quantity_needed - req.quantity_fulfilled),
      fulfillment_mode: hopping?.fulfillment_mode ?? 'HOSPITAL_PROCUREMENT',
      item_category: hopping?.item_category ?? 'MEDICINE',
      operational_status: hopping?.operational_status ?? null,
      active_partner_store_name:
        hopping?.accepted_store_name ?? hopping?.current_store_name ?? null,
      active_partner_store_distance_km:
        hopping?.accepted_store_distance_km ??
        hopping?.current_store_distance_km ??
        null,
      attempts_count: hopping?.attempts.length ?? 0,
      linked_prescription_id: meta.linked_prescription_id,
      linked_prescription_item_id: meta.linked_prescription_item_id,
      selected_supplier_id: meta.selected_supplier_id,
      selected_supplier_name: selectedSupplier?.name ?? null,
      procurement_reference: meta.procurement_reference,
      matching_supplier_count: matchingSuppliers.length,
      matching_suppliers: matchingSuppliers,
      events,
      hopping,
    }
  }

  function evaluatePrescriptionRecord(
    record: MockPharmacyState['prescriptions'][number]
  ): DispensingPrescriptionDetail {
    const todayIST = getCurrentISTDate()
    const rxAudits = state.substitutionAudits.filter(
      (a) => a.prescription_id === record.summary.prescription_id
    )

    const items: DispensingItemEvaluation[] = record.items.map((item) => {
      const med = state.medicines.find((m) => m.id === item.medicine_id)
      const fefoPlan = computeFefoAllocation(
        med,
        state.batches,
        item.quantity,
        todayIST
      )
      const expiredStock = state.batches
        .filter(
          (b) =>
            b.medicine_id === item.medicine_id &&
            isBatchExpired(b.expiry_date, todayIST)
        )
        .reduce((sum, b) => sum + b.quantity, 0)

      const alternatives =
        record.summary.status === 'PENDING' && !fefoPlan.is_fulfilled
          ? findVerifiedGenericAlternatives({
              prescriptionId: record.summary.prescription_id,
              prescriptionItemId: item.item_id,
              originalMedicine: med,
              requiredQuantity: item.quantity,
              allMedicines: state.medicines,
              allBatches: state.batches,
              formulationByMedicineId: state.formulationByMedicineId,
              previewApprovals: state.previewApprovals,
              todayIST,
            })
          : []

      const itemAudit =
        rxAudits.find((a) => a.prescription_item_id === item.item_id) ?? null

      return {
        ...item,
        medicine_is_active: med?.is_active ?? false,
        available_usable_stock: fefoPlan.total_usable_available,
        expired_stock: expiredStock,
        shortage_quantity: fefoPlan.shortage_quantity,
        fefo_plan: fefoPlan,
        alternatives,
        needs_emf_escalation:
          record.summary.status === 'PENDING' &&
          !fefoPlan.is_fulfilled &&
          alternatives.length === 0,
        active_emergency_request_id:
          record.summary.status === 'PENDING'
            ? findActiveEmfRequestForPrescriptionItem(item.item_id)
            : null,
        substitution_audit: itemAudit,
      }
    })

    let stockReadiness: DispensingStockReadiness
    if (record.summary.status === 'DISPENSED') {
      stockReadiness = 'DISPENSED'
    } else if (record.summary.status === 'CANCELLED') {
      stockReadiness = 'CANCELLED'
    } else {
      const shortageItems = items.filter((i) => !i.fefo_plan.is_fulfilled)
      if (shortageItems.length === 0) {
        stockReadiness = 'READY'
      } else if (shortageItems.every((i) => i.alternatives.length > 0)) {
        stockReadiness = 'ALTERNATIVE_AVAILABLE'
      } else {
        stockReadiness = 'SHORTAGE'
      }
    }

    const packing = state.prescriptionPacking[record.summary.prescription_id] ?? {
      packing_status:
        record.summary.status === 'DISPENSED'
          ? ('DISPENSED' as const)
          : ('NEW_PRESCRIPTION' as const),
      packed_by_id: null,
      packed_by_name: null,
      packing_started_at: null,
      packing_completed_at: null,
      attendant_name: null,
    }

    return {
      prescription: { ...record.summary },
      items,
      stock_readiness: stockReadiness,
      can_dispense_as_prescribed:
        record.summary.status === 'PENDING' &&
        items.every((i) => i.fefo_plan.is_fulfilled),
      packing_status:
        record.summary.status === 'DISPENSED'
          ? 'DISPENSED'
          : packing.packing_status,
      packed_by_id: packing.packed_by_id,
      packed_by_name: packing.packed_by_name,
      packing_started_at: packing.packing_started_at,
      packing_completed_at: packing.packing_completed_at,
      attendant_name: packing.attendant_name,
      substitution_audits: rxAudits.map((a) => ({
        ...a,
        allocated_batches: a.allocated_batches.map((b) => ({ ...b })),
      })),
      billing_handoff: state.billingHandoffs[record.summary.prescription_id]
        ? structuredClone(state.billingHandoffs[record.summary.prescription_id])
        : null,
    }
  }

  function findMedicineOrThrow(medicineId: string): Medicine {
    const medicine = state.medicines.find((m) => m.id === medicineId)
    if (!medicine) {
      throw new PharmacyRepositoryError(
        'NOT_FOUND',
        'Selected medicine was not found in the pharmacy catalog.'
      )
    }
    return medicine
  }

  function findBatchOrThrow(batchId: string): InventoryBatch {
    const batch = state.batches.find((b) => b.id === batchId)
    if (!batch) {
      throw new PharmacyRepositoryError(
        'NOT_FOUND',
        'Selected inventory batch was not found.'
      )
    }
    return batch
  }

  function enrichBatch(batch: InventoryBatch): InventoryBatchWithDetails {
    const todayIST = getCurrentISTDate()
    const medicine = state.medicines.find((m) => m.id === batch.medicine_id)
    const supplier = batch.supplier_id
      ? state.suppliers.find((s) => s.id === batch.supplier_id)
      : null

    return {
      ...batch,
      medicine_name: medicine?.name ?? 'Unknown Medicine',
      medicine_generic_name: medicine?.generic_name ?? null,
      medicine_form: medicine?.form ?? 'OTHER',
      medicine_strength: medicine?.strength ?? null,
      medicine_unit: medicine?.unit ?? 'units',
      medicine_is_active: medicine?.is_active ?? false,
      supplier_name: supplier?.name ?? null,
      expiry_status: getBatchExpiryStatus(batch.expiry_date, todayIST),
      days_until_expiry: diffDaysFromISTDate(batch.expiry_date, todayIST),
      is_usable: isBatchUsable(batch, todayIST),
    }
  }

  function enrichTransaction(
    txn: StockTransaction
  ): StockTransactionWithDetails {
    const medicine = state.medicines.find((m) => m.id === txn.medicine_id)
    const batch = txn.batch_id
      ? state.batches.find((b) => b.id === txn.batch_id)
      : null

    return {
      ...txn,
      medicine_name: medicine?.name ?? 'Unknown Medicine',
      medicine_unit: medicine?.unit ?? 'units',
      batch_number: batch?.batch_number ?? null,
      performed_by_name:
        state.actorNames[txn.performed_by] ?? 'Pharmacy Staff',
    }
  }

  function rememberActor(actor: PharmacyActorContext) {
    if (actor.userId && actor.fullName) {
      state.actorNames[actor.userId] = actor.fullName
    }
  }

  return {
    mode: 'mock',

    async listMedicines(
      filters: MedicineListFilters = {}
    ): Promise<MedicineWithStockSummary[]> {
      assertDevelopmentMockMode()
      const todayIST = getCurrentISTDate()
      const search = (filters.search ?? '').trim().toLowerCase()
      const category = (filters.category ?? '').trim().toUpperCase()
      const form = (filters.form ?? '').trim().toUpperCase()
      const isActiveFilter = filters.isActive ?? 'all'
      const stockStatusFilter = filters.stockStatus ?? 'all'

      return state.medicines
        .map((medicine) =>
          computeMedicineStockSummary(medicine, state.batches, todayIST)
        )
        .filter((item) => {
          if (isActiveFilter !== 'all' && item.is_active !== isActiveFilter) {
            return false
          }
          if (category && category !== 'ALL' && item.category.toUpperCase() !== category) {
            return false
          }
          if (form && form !== 'ALL' && item.form.toUpperCase() !== form) {
            return false
          }
          if (
            stockStatusFilter !== 'all' &&
            item.stock_status !== stockStatusFilter
          ) {
            return false
          }
          if (search) {
            const haystack = [
              item.name,
              item.generic_name ?? '',
              item.brand ?? '',
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(search)) {
              return false
            }
          }
          return true
        })
        .sort((a, b) => a.name.localeCompare(b.name))
    },

    async getMedicineById(
      medicineId: string
    ): Promise<MedicineWithStockSummary | null> {
      assertDevelopmentMockMode()
      const medicine = state.medicines.find((m) => m.id === medicineId)
      if (!medicine) return null
      return computeMedicineStockSummary(
        medicine,
        state.batches,
        getCurrentISTDate()
      )
    },

    async createMedicine(
      input: CreateMedicineInput,
      actor: PharmacyActorContext
    ): Promise<MedicineWithStockSummary> {
      assertDevelopmentMockMode()
      const parsed = createMedicineSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid medicine details.'
        )
      }

      const data = parsed.data
      const normalizedName = data.name.toLowerCase()
      const normalizedForm = data.form.toLowerCase()
      const normalizedStrength = (data.strength ?? '').toLowerCase()

      const duplicate = state.medicines.find(
        (m) =>
          m.name.toLowerCase() === normalizedName &&
          m.form.toLowerCase() === normalizedForm &&
          (m.strength ?? '').toLowerCase() === normalizedStrength
      )
      if (duplicate) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'A medicine with the same name, form, and strength already exists.'
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      const created: Medicine = {
        id: generatePreviewUuid(),
        name: data.name,
        generic_name: data.generic_name,
        brand: data.brand,
        category: data.category.toUpperCase(),
        form: data.form.toUpperCase(),
        strength: data.strength,
        unit: data.unit,
        requires_prescription: data.requires_prescription,
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      }

      state.medicines.push(created)
      return computeMedicineStockSummary(
        created,
        state.batches,
        getCurrentISTDate()
      )
    },

    async updateMedicine(
      input: UpdateMedicineInput,
      actor: PharmacyActorContext
    ): Promise<MedicineWithStockSummary> {
      assertDevelopmentMockMode()
      const parsed = updateMedicineSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid medicine update details.'
        )
      }

      const data = parsed.data
      const existing = findMedicineOrThrow(data.id)

      const duplicate = state.medicines.find(
        (m) =>
          m.id !== existing.id &&
          m.name.toLowerCase() === data.name.toLowerCase() &&
          m.form.toLowerCase() === data.form.toLowerCase() &&
          (m.strength ?? '').toLowerCase() === (data.strength ?? '').toLowerCase()
      )
      if (duplicate) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'Another medicine with the same name, form, and strength already exists.'
        )
      }

      rememberActor(actor)
      existing.name = data.name
      existing.generic_name = data.generic_name
      existing.brand = data.brand
      existing.category = data.category.toUpperCase()
      existing.form = data.form.toUpperCase()
      existing.strength = data.strength
      existing.unit = data.unit
      existing.requires_prescription = data.requires_prescription
      if (typeof data.is_active === 'boolean') {
        existing.is_active = data.is_active
      }
      existing.updated_at = new Date().toISOString()

      return computeMedicineStockSummary(
        existing,
        state.batches,
        getCurrentISTDate()
      )
    },

    async setMedicineActiveStatus(
      input: ToggleMedicineStatusInput,
      actor: PharmacyActorContext
    ): Promise<MedicineWithStockSummary> {
      assertDevelopmentMockMode()
      const parsed = toggleMedicineStatusSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid status update request.'
        )
      }

      const existing = findMedicineOrThrow(parsed.data.id)
      rememberActor(actor)
      existing.is_active = parsed.data.is_active
      existing.updated_at = new Date().toISOString()

      return computeMedicineStockSummary(
        existing,
        state.batches,
        getCurrentISTDate()
      )
    },

    async listBatches(
      filters: BatchListFilters = {}
    ): Promise<InventoryBatchWithDetails[]> {
      assertDevelopmentMockMode()
      const search = (filters.search ?? '').trim().toLowerCase()
      const medicineId = filters.medicineId?.trim() || ''
      const supplierId = filters.supplierId?.trim() || ''
      const expiryStatusFilter = filters.expiryStatus ?? 'all'
      const stockAvailability = filters.stockAvailability ?? 'all'
      const includeEmpty = filters.includeEmpty ?? true

      return state.batches
        .map(enrichBatch)
        .filter((batch) => {
          if (!includeEmpty && batch.quantity <= 0) {
            return false
          }
          if (stockAvailability === 'in_stock' && batch.quantity <= 0) {
            return false
          }
          if (stockAvailability === 'empty' && batch.quantity > 0) {
            return false
          }
          if (medicineId && batch.medicine_id !== medicineId) {
            return false
          }
          if (supplierId && batch.supplier_id !== supplierId) {
            return false
          }
          if (
            expiryStatusFilter !== 'all' &&
            batch.expiry_status !== expiryStatusFilter
          ) {
            return false
          }
          if (search) {
            const haystack = [
              batch.batch_number,
              batch.medicine_name,
              batch.medicine_generic_name ?? '',
              batch.supplier_name ?? '',
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(search)) {
              return false
            }
          }
          return true
        })
        .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))
    },

    async getBatchById(
      batchId: string
    ): Promise<InventoryBatchWithDetails | null> {
      assertDevelopmentMockMode()
      const batch = state.batches.find((b) => b.id === batchId)
      return batch ? enrichBatch(batch) : null
    },

    async receiveStock(
      input: ReceiveStockInput,
      actor: PharmacyActorContext
    ): Promise<StockMutationResult> {
      assertDevelopmentMockMode()
      const parsed = receiveStockSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid stock receipt details.'
        )
      }

      const data = parsed.data
      const medicine = findMedicineOrThrow(data.medicine_id)
      if (!medicine.is_active) {
        throw new PharmacyRepositoryError(
          'INACTIVE_MEDICINE',
          'Cannot receive stock for an inactive medicine. Reactivate it first.'
        )
      }

      if (data.supplier_id) {
        const supplier = state.suppliers.find(
          (s) => s.id === data.supplier_id && s.is_active
        )
        if (!supplier) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Selected supplier was not found or is inactive.'
          )
        }
      }

      const duplicateBatch = state.batches.find(
        (b) =>
          b.medicine_id === data.medicine_id &&
          b.batch_number.toLowerCase() === data.batch_number.toLowerCase()
      )
      if (duplicateBatch) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Batch ${data.batch_number} already exists for ${medicine.name}. Use stock adjustment to update an existing batch.`
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()

      const newBatch: InventoryBatch = {
        id: generatePreviewUuid(),
        medicine_id: data.medicine_id,
        batch_number: data.batch_number,
        quantity: data.quantity,
        unit_cost: data.unit_cost,
        selling_price: data.selling_price,
        manufacture_date: data.manufacture_date,
        expiry_date: data.expiry_date,
        supplier_id: data.supplier_id,
        received_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      }

      const newTxn: StockTransaction = {
        id: generatePreviewUuid(),
        medicine_id: data.medicine_id,
        batch_id: newBatch.id,
        transaction_type: 'IN',
        quantity: Math.abs(data.quantity),
        reference_id: null,
        reference_type: 'supplier_receipt',
        performed_by: actor.userId,
        notes: data.notes ?? `Received batch ${data.batch_number}`,
        transacted_at: nowIso,
        created_at: nowIso,
      }

      state.batches.push(newBatch)
      state.transactions.push(newTxn)

      return {
        batch: enrichBatch(newBatch),
        transaction: enrichTransaction(newTxn),
      }
    },

    async adjustStock(
      input: AdjustStockInput,
      actor: PharmacyActorContext
    ): Promise<StockMutationResult> {
      assertDevelopmentMockMode()
      const parsed = adjustStockSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid stock adjustment details.'
        )
      }

      const data = parsed.data
      findMedicineOrThrow(data.medicine_id)
      const batch = findBatchOrThrow(data.batch_id)

      if (batch.medicine_id !== data.medicine_id) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          'Selected batch does not belong to the specified medicine.'
        )
      }

      const todayIST = getCurrentISTDate()
      const batchExpired = isBatchExpired(batch.expiry_date, todayIST)

      if (data.transaction_type === 'OUT' && batchExpired) {
        throw new PharmacyRepositoryError(
          'EXPIRED_BATCH',
          'Cannot issue stock from an expired batch. Record an EXPIRED write-off instead.'
        )
      }

      if (data.transaction_type === 'EXPIRED' && !batchExpired) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          'Expired stock write-offs can only be recorded for batches that have already expired (IST).'
        )
      }

      const signedDelta = computeSignedStockQuantity(
        data.transaction_type,
        data.quantity
      )
      const stockCheck = validateNonNegativeStock(batch.quantity, signedDelta)
      if (!stockCheck.valid) {
        throw new PharmacyRepositoryError(
          'INSUFFICIENT_STOCK',
          `Insufficient stock in batch ${batch.batch_number}. Available: ${batch.quantity}, requested change: ${signedDelta}.`
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()

      batch.quantity = stockCheck.resultingQuantity
      batch.updated_at = nowIso

      const newTxn: StockTransaction = {
        id: generatePreviewUuid(),
        medicine_id: data.medicine_id,
        batch_id: batch.id,
        transaction_type: data.transaction_type,
        quantity: signedDelta,
        reference_id: data.reference_id,
        reference_type: data.reference_type ?? 'manual_adjustment',
        performed_by: actor.userId,
        notes: data.notes,
        transacted_at: nowIso,
        created_at: nowIso,
      }

      state.transactions.push(newTxn)

      return {
        batch: enrichBatch(batch),
        transaction: enrichTransaction(newTxn),
      }
    },

    async listStockTransactions(
      filters: StockTransactionFilters = {}
    ): Promise<StockTransactionWithDetails[]> {
      assertDevelopmentMockMode()
      const search = (filters.search ?? '').trim().toLowerCase()
      const medicineId = filters.medicineId?.trim() || ''
      const batchId = filters.batchId?.trim() || ''
      const txnType = filters.transactionType ?? 'all'
      const dateFilter = (filters.date ?? '').trim()
      const limit =
        typeof filters.limit === 'number' && filters.limit > 0
          ? Math.min(filters.limit, 500)
          : 200

      return state.transactions
        .map((txn, index) => ({ txn: enrichTransaction(txn), index }))
        .filter(({ txn }) => {
          if (medicineId && txn.medicine_id !== medicineId) return false
          if (batchId && txn.batch_id !== batchId) return false
          if (txnType !== 'all' && txn.transaction_type !== txnType) return false
          if (dateFilter) {
            const txnDateIST = getTodayISTDate(new Date(txn.transacted_at))
            if (txnDateIST !== dateFilter) return false
          }
          if (search) {
            const haystack = [
              txn.medicine_name,
              txn.batch_number ?? '',
              txn.transaction_type,
              txn.notes ?? '',
              txn.performed_by_name,
              txn.reference_type ?? '',
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort((a, b) => {
          const timeDiff =
            Date.parse(b.txn.transacted_at) - Date.parse(a.txn.transacted_at)
          if (timeDiff !== 0) return timeDiff
          return b.index - a.index
        })
        .slice(0, limit)
        .map(({ txn }) => txn)
    },

    async getInventorySummary(): Promise<PharmacyInventorySummary> {
      assertDevelopmentMockMode()
      return computePharmacyInventorySummary(
        state.medicines,
        state.batches,
        getCurrentISTDate()
      )
    },

    async listActiveSuppliers(): Promise<PharmacySupplierOption[]> {
      assertDevelopmentMockMode()
      return state.suppliers
        .filter((s) => s.is_active)
        .map((s) => ({ id: s.id, name: s.name, is_active: s.is_active }))
        .sort((a, b) => a.name.localeCompare(b.name))
    },

    async listDispensingPrescriptions(
      filters: DispensingQueueFilters = {}
    ): Promise<DispensingPrescriptionQueueItem[]> {
      assertDevelopmentMockMode()
      const search = (filters.search ?? '').trim().toLowerCase()
      const statusFilter = filters.status ?? 'all'
      const dateFilter = (filters.date ?? '').trim()

      return state.prescriptions
        .map((record) => {
          const detail = evaluatePrescriptionRecord(record)
          const shortageItems = detail.items.filter(
            (i) => !i.fefo_plan.is_fulfilled
          )
          const altEligible = shortageItems.filter(
            (i) => i.alternatives.length > 0
          )
          return {
            ...detail.prescription,
            stock_readiness: detail.stock_readiness,
            shortage_item_count:
              detail.prescription.status === 'PENDING'
                ? shortageItems.length
                : 0,
            alternative_eligible_count:
              detail.prescription.status === 'PENDING' ? altEligible.length : 0,
            has_substitution_audit: detail.substitution_audits.length > 0,
            packing_status: detail.packing_status,
            packed_by_id: detail.packed_by_id,
            packed_by_name: detail.packed_by_name,
            packing_started_at: detail.packing_started_at,
            packing_completed_at: detail.packing_completed_at,
            attendant_name: detail.attendant_name,
          }
        })
        .filter((item) => {
          if (statusFilter !== 'all' && item.status !== statusFilter) {
            return false
          }
          if (dateFilter) {
            const rxDateIST = getTodayISTDate(new Date(item.created_at))
            if (rxDateIST !== dateFilter) return false
          }
          if (search) {
            const rxCode = `rx-${item.prescription_id.slice(0, 8)}`.toLowerCase()
            const haystack = [
              item.patient_name,
              item.patient_mrn,
              item.prescription_id,
              rxCode,
              item.doctor_name,
              item.department_name,
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort(
          (a, b) =>
            Date.parse(b.created_at) - Date.parse(a.created_at) ||
            b.prescription_id.localeCompare(a.prescription_id)
        )
    },

    async getDispensingPrescriptionDetail(
      prescriptionId: string
    ): Promise<DispensingPrescriptionDetail | null> {
      assertDevelopmentMockMode()
      const record = state.prescriptions.find(
        (r) => r.summary.prescription_id === prescriptionId
      )
      if (!record) return null
      return evaluatePrescriptionRecord(record)
    },

    async getDispensingQueueSummary(): Promise<DispensingQueueSummary> {
      assertDevelopmentMockMode()
      const items = await this.listDispensingPrescriptions()
      let pending = 0
      let ready = 0
      let shortage = 0
      let dispensed = 0
      let cancelled = 0

      for (const item of items) {
        if (item.status === 'PENDING') {
          pending += 1
          if (item.stock_readiness === 'READY') {
            ready += 1
          } else {
            shortage += 1
          }
        } else if (item.status === 'DISPENSED') {
          dispensed += 1
        } else if (item.status === 'CANCELLED') {
          cancelled += 1
        }
      }

      return {
        total_prescriptions: items.length,
        pending_prescriptions: pending,
        ready_to_dispense_count: ready,
        shortage_prescriptions_count: shortage,
        dispensed_prescriptions: dispensed,
        cancelled_prescriptions: cancelled,
      }
    },

    async dispensePrescription(
      input: DispensePrescriptionInput,
      actor: PharmacyActorContext
    ): Promise<DispensePrescriptionResult> {
      assertDevelopmentMockMode()

      const parsed = dispensePrescriptionSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid dispensing request.'
        )
      }

      const data = parsed.data

      // Concurrency / duplicate submission guard
      if (inFlightPrescriptionIds.has(data.prescription_id)) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'This prescription is already being dispensed. Please wait and refresh.'
        )
      }

      inFlightPrescriptionIds.add(data.prescription_id)
      try {
        const record = state.prescriptions.find(
          (r) => r.summary.prescription_id === data.prescription_id
        )
        if (!record) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Prescription was not found.'
          )
        }

        if (record.summary.status !== 'PENDING') {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `Prescription cannot be dispensed because its status is already ${record.summary.status}.`
          )
        }

        if (record.items.length === 0) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'Prescription has no items to dispense.'
          )
        }

        const substitutionByItemId = new Map(
          data.substitutions.map((s) => [s.prescription_item_id, s])
        )

        // Reject unknown item IDs in substitution payload
        for (const sub of data.substitutions) {
          const exists = record.items.some(
            (i) => i.item_id === sub.prescription_item_id
          )
          if (!exists) {
            throw new PharmacyRepositoryError(
              'VALIDATION_ERROR',
              'Substitution references an item that does not belong to this prescription.'
            )
          }
        }

        // ── PHASE 1: FULL VALIDATION & PLANNING ON VIRTUAL BATCH SNAPSHOT ──
        // Nothing in `state` is mutated until EVERY item passes validation.
        const todayIST = getCurrentISTDate()
        const virtualBatches: InventoryBatch[] = state.batches.map((b) => ({
          ...b,
        }))

        const plannedDeductions: {
          batchId: string
          batchNumber: string
          medicineId: string
          medicineName: string
          originalMedicineId: string
          prescriptionItemId: string
          quantity: number
          sellingPrice: number
          isSubstituted: boolean
        }[] = []

        const plannedAudits: PreviewSubstitutionAuditRecord[] = []
        const nowIso = new Date().toISOString()

        for (const item of record.items) {
          const originalMed = state.medicines.find(
            (m) => m.id === item.medicine_id
          )
          const subSelection = substitutionByItemId.get(item.item_id)

          if (!subSelection) {
            if (!originalMed || !originalMed.is_active) {
              throw new PharmacyRepositoryError(
                'INACTIVE_MEDICINE',
                `${item.medicine_name} is inactive and cannot be dispensed.`
              )
            }

            const plan = computeFefoAllocation(
              originalMed,
              virtualBatches,
              item.quantity,
              todayIST
            )
            if (!plan.is_fulfilled) {
              throw new PharmacyRepositoryError(
                'INSUFFICIENT_STOCK',
                `Insufficient non-expired stock for ${item.medicine_name}. Needed: ${item.quantity}, available: ${plan.total_usable_available}.`
              )
            }

            for (const slice of plan.slices) {
              const vb = virtualBatches.find((b) => b.id === slice.batch_id)
              if (!vb || vb.quantity < slice.allocated_quantity) {
                throw new PharmacyRepositoryError(
                  'INSUFFICIENT_STOCK',
                  `Concurrent stock shortage detected in batch ${slice.batch_number}.`
                )
              }
              vb.quantity -= slice.allocated_quantity
              plannedDeductions.push({
                batchId: slice.batch_id,
                batchNumber: slice.batch_number,
                medicineId: originalMed.id,
                medicineName: originalMed.name,
                originalMedicineId: item.medicine_id,
                prescriptionItemId: item.item_id,
                quantity: slice.allocated_quantity,
                sellingPrice: slice.selling_price,
                isSubstituted: false,
              })
            }
          } else {
            // Substitution path: verify shortage, formulation match, approval & stock
            const origPlan = computeFefoAllocation(
              originalMed,
              virtualBatches,
              item.quantity,
              todayIST
            )
            if (origPlan.is_fulfilled) {
              throw new PharmacyRepositoryError(
                'VALIDATION_ERROR',
                `${item.medicine_name} has sufficient stock and does not require substitution.`
              )
            }

            const eligibleAlternatives = findVerifiedGenericAlternatives({
              prescriptionId: record.summary.prescription_id,
              prescriptionItemId: item.item_id,
              originalMedicine: originalMed,
              requiredQuantity: item.quantity,
              allMedicines: state.medicines,
              allBatches: virtualBatches,
              formulationByMedicineId: state.formulationByMedicineId,
              previewApprovals: state.previewApprovals,
              todayIST,
            })

            const matchedAlt = eligibleAlternatives.find(
              (a) =>
                a.alternative_medicine_id ===
                subSelection.alternative_medicine_id
            )
            if (!matchedAlt) {
              throw new PharmacyRepositoryError(
                'VALIDATION_ERROR',
                'Selected alternative medicine is not a verified equivalent with sufficient non-expired stock.'
              )
            }

            if (
              !matchedAlt.preview_prescriber_approval ||
              matchedAlt.preview_prescriber_approval.approval_reference !==
                subSelection.approval_reference
            ) {
              throw new PharmacyRepositoryError(
                'VALIDATION_ERROR',
                'Valid prescriber approval is required before substituting an alternative medicine.'
              )
            }

            const altMed = state.medicines.find(
              (m) => m.id === subSelection.alternative_medicine_id
            )
            const altPlan = computeFefoAllocation(
              altMed,
              virtualBatches,
              item.quantity,
              todayIST
            )
            if (!altPlan.is_fulfilled || !altMed) {
              throw new PharmacyRepositoryError(
                'INSUFFICIENT_STOCK',
                `Insufficient non-expired stock for alternative ${matchedAlt.alternative_medicine_name}.`
              )
            }

            for (const slice of altPlan.slices) {
              const vb = virtualBatches.find((b) => b.id === slice.batch_id)
              if (!vb || vb.quantity < slice.allocated_quantity) {
                throw new PharmacyRepositoryError(
                  'INSUFFICIENT_STOCK',
                  `Concurrent stock shortage detected in batch ${slice.batch_number}.`
                )
              }
              vb.quantity -= slice.allocated_quantity
              plannedDeductions.push({
                batchId: slice.batch_id,
                batchNumber: slice.batch_number,
                medicineId: altMed.id,
                medicineName: altMed.name,
                originalMedicineId: item.medicine_id,
                prescriptionItemId: item.item_id,
                quantity: slice.allocated_quantity,
                sellingPrice: slice.selling_price,
                isSubstituted: true,
              })
            }

            plannedAudits.push({
              id: generatePreviewUuid(),
              prescription_id: record.summary.prescription_id,
              prescription_item_id: item.item_id,
              original_medicine_id: item.medicine_id,
              original_medicine_name: item.medicine_name,
              actual_dispensed_medicine_id: altMed.id,
              actual_dispensed_medicine_name: altMed.name,
              quantity: item.quantity,
              substitution_reason: subSelection.substitution_reason,
              pharmacist_actor_id: actor.userId,
              pharmacist_actor_name: actor.fullName,
              approval_reference:
                matchedAlt.preview_prescriber_approval.approval_reference,
              approval_status: matchedAlt.preview_prescriber_approval.status,
              timestamp: nowIso,
              allocated_batches: altPlan.slices.map((s) => ({
                batch_id: s.batch_id,
                batch_number: s.batch_number,
                quantity: s.allocated_quantity,
              })),
            })
          }
        }

        // ── PHASE 2: ATOMIC COMMIT TO ISOLATED STATE ──
        rememberActor(actor)
        const transactionIds: string[] = []
        const billingItems: DispensingBillingLineItem[] = []

        for (const ded of plannedDeductions) {
          const liveBatch = state.batches.find((b) => b.id === ded.batchId)
          if (!liveBatch) {
            throw new PharmacyRepositoryError(
              'NOT_FOUND',
              `Batch ${ded.batchNumber} disappeared during dispensing.`
            )
          }
          liveBatch.quantity -= ded.quantity
          liveBatch.updated_at = nowIso

          const txnId = generatePreviewUuid()
          const txn: StockTransaction = {
            id: txnId,
            medicine_id: ded.medicineId,
            batch_id: ded.batchId,
            transaction_type: 'OUT',
            quantity: -Math.abs(ded.quantity),
            reference_id: record.summary.prescription_id,
            reference_type: 'prescription',
            performed_by: actor.userId,
            notes: ded.isSubstituted
              ? `Dispensed approved equivalent ${ded.medicineName} for prescription ${record.summary.prescription_id.slice(0, 8).toUpperCase()}`
              : `Dispensed for prescription ${record.summary.prescription_id.slice(0, 8).toUpperCase()}`,
            transacted_at: nowIso,
            created_at: nowIso,
          }
          state.transactions.push(txn)
          transactionIds.push(txnId)

          const lineTotal = Number((ded.quantity * ded.sellingPrice).toFixed(2))
          billingItems.push({
            source_line_reference: `DISPENSE:${record.summary.prescription_id}:${ded.prescriptionItemId}:${ded.batchId}`,
            prescription_item_id: ded.prescriptionItemId,
            original_medicine_id: ded.originalMedicineId,
            actual_dispensed_medicine_id: ded.medicineId,
            actual_dispensed_medicine_name: ded.medicineName,
            is_substituted: ded.isSubstituted,
            batch_id: ded.batchId,
            batch_number: ded.batchNumber,
            quantity: ded.quantity,
            unit_selling_price: ded.sellingPrice,
            line_total: lineTotal,
          })
        }

        // Original prescription items remain 100% preserved unchanged.
        record.summary.status = 'DISPENSED'
        record.summary.dispensed_at = nowIso
        record.summary.dispensed_by_name = actor.fullName
        record.summary.updated_at = nowIso

        const existingPack = state.prescriptionPacking[
          record.summary.prescription_id
        ] ?? {
          packing_status: 'DISPENSED' as const,
          packed_by_id: actor.userId,
          packed_by_name: actor.fullName,
          packing_started_at: nowIso,
          packing_completed_at: nowIso,
          attendant_name: null,
        }
        state.prescriptionPacking[record.summary.prescription_id] = {
          ...existingPack,
          packing_status: 'DISPENSED',
          packed_by_id: existingPack.packed_by_id ?? actor.userId,
          packed_by_name: existingPack.packed_by_name ?? actor.fullName,
          packing_completed_at: existingPack.packing_completed_at ?? nowIso,
        }

        // Auto-mark related unread prescription notification as read upon dispensing
        for (const notif of state.prescriptionNotifications) {
          if (notif.prescription_id === record.summary.prescription_id) {
            notif.is_read = true
          }
        }

        for (const audit of plannedAudits) {
          state.substitutionAudits.push(audit)
        }

        const billingHandoff: DispensingBillingHandoff = {
          source_reference: `DISPENSE:${record.summary.prescription_id}`,
          prescription_id: record.summary.prescription_id,
          patient_id: record.summary.patient_id,
          patient_name: record.summary.patient_name,
          patient_mrn: record.summary.patient_mrn,
          dispensed_at: nowIso,
          dispensed_by: actor.userId,
          dispensed_by_name: actor.fullName,
          items: billingItems,
          estimated_total: Number(
            billingItems.reduce((sum, i) => sum + i.line_total, 0).toFixed(2)
          ),
        }
        state.billingHandoffs[record.summary.prescription_id] = billingHandoff

        return {
          prescription: { ...record.summary },
          transaction_ids: transactionIds,
          substitution_audits: plannedAudits,
          billing_handoff: structuredClone(billingHandoff),
        }
      } finally {
        inFlightPrescriptionIds.delete(data.prescription_id)
      }
    },

    // ─── Phase 05B: Preview Packing Workflow & Prescription Notifications ─────

    async startPrescriptionPacking(
      prescriptionId: string,
      actor: PharmacyActorContext
    ): Promise<DispensingPrescriptionDetail> {
      assertDevelopmentMockMode()
      const record = state.prescriptions.find(
        (r) => r.summary.prescription_id === prescriptionId
      )
      if (!record) {
        throw new PharmacyRepositoryError('NOT_FOUND', 'Prescription not found.')
      }
      if (record.summary.status !== 'PENDING') {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Cannot start packing because prescription status is ${record.summary.status}.`
        )
      }

      const existing = state.prescriptionPacking[prescriptionId] ?? {
        packing_status: 'NEW_PRESCRIPTION' as const,
        packed_by_id: null,
        packed_by_name: null,
        packing_started_at: null,
        packing_completed_at: null,
        attendant_name: null,
      }

      if (existing.packing_status !== 'NEW_PRESCRIPTION') {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Packing has already been claimed (current state: ${existing.packing_status}).`
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      // Packing NEVER deducts stock or creates invoices.
      state.prescriptionPacking[prescriptionId] = {
        ...existing,
        packing_status: 'PACKING',
        packed_by_id: actor.userId,
        packed_by_name: actor.fullName,
        packing_started_at: nowIso,
      }

      return evaluatePrescriptionRecord(record)
    },

    async completePrescriptionPacking(
      prescriptionId: string,
      actor: PharmacyActorContext
    ): Promise<DispensingPrescriptionDetail> {
      assertDevelopmentMockMode()
      const record = state.prescriptions.find(
        (r) => r.summary.prescription_id === prescriptionId
      )
      if (!record) {
        throw new PharmacyRepositoryError('NOT_FOUND', 'Prescription not found.')
      }
      if (record.summary.status !== 'PENDING') {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Cannot complete packing because prescription status is ${record.summary.status}.`
        )
      }

      const existing = state.prescriptionPacking[prescriptionId]
      if (!existing || existing.packing_status !== 'PACKING') {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'Packing must be started before it can be marked Ready for Collection.'
        )
      }

      if (existing.packed_by_id && existing.packed_by_id !== actor.userId) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Packing is currently assigned to ${existing.packed_by_name ?? 'another pharmacist'}.`
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      // Completing packing NEVER deducts stock or creates invoices.
      state.prescriptionPacking[prescriptionId] = {
        ...existing,
        packing_status: 'READY_FOR_COLLECTION',
        packing_completed_at: nowIso,
      }

      return evaluatePrescriptionRecord(record)
    },

    async listPrescriptionNotifications(): Promise<
      PreviewPrescriptionNotification[]
    > {
      assertDevelopmentMockMode()
      return state.prescriptionNotifications
        .map((n) => ({ ...n }))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    },

    async markPrescriptionNotificationRead(
      notificationId: string
    ): Promise<void> {
      assertDevelopmentMockMode()
      const notif = state.prescriptionNotifications.find(
        (n) => n.id === notificationId
      )
      if (notif) {
        notif.is_read = true
      }
    },

    async markAllPrescriptionNotificationsRead(): Promise<void> {
      assertDevelopmentMockMode()
      for (const notif of state.prescriptionNotifications) {
        notif.is_read = true
      }
    },

    async ensurePrescriptionNotification(
      prescriptionId: string
    ): Promise<PreviewPrescriptionNotification | null> {
      assertDevelopmentMockMode()
      const record = state.prescriptions.find(
        (r) => r.summary.prescription_id === prescriptionId
      )
      if (!record || record.summary.status !== 'PENDING') return null

      const dedupeKey = `RX_NEW:${prescriptionId}`
      const existing = state.prescriptionNotifications.find(
        (n) => n.dedupe_key === dedupeKey
      )
      if (existing) {
        return { ...existing }
      }

      const created: PreviewPrescriptionNotification = {
        id: generatePreviewUuid(),
        prescription_id: prescriptionId,
        dedupe_key: dedupeKey,
        title: `New Prescription — ${record.summary.patient_name} (${record.summary.patient_mrn})`,
        body: `Dr. ${record.summary.doctor_name} (${record.summary.department_name}) issued ${record.summary.item_count} item(s).`,
        type: 'INFO',
        is_read: false,
        created_at: record.summary.created_at,
      }
      state.prescriptionNotifications.push(created)
      return { ...created }
    },

    // ─── Phase 04: Supplier Management ────────────────────────────────────────

    async listSuppliers(
      filters: SupplierListFilters = {}
    ): Promise<SupplierWithCatalog[]> {
      assertDevelopmentMockMode()
      const search = (filters.search ?? '').trim().toLowerCase()
      const isActiveFilter = filters.isActive ?? 'all'

      return state.suppliers
        .map(enrichSupplierWithCatalog)
        .filter((sup) => {
          if (isActiveFilter !== 'all' && sup.is_active !== isActiveFilter) {
            return false
          }
          if (search) {
            const haystack = [
              sup.name,
              sup.contact_person ?? '',
              sup.phone,
              sup.email ?? '',
              sup.license_number ?? '',
              sup.address ?? '',
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort((a, b) => a.name.localeCompare(b.name))
    },

    async getSupplierSummary(): Promise<SupplierSummary> {
      assertDevelopmentMockMode()
      const activeSuppliers = state.suppliers.filter((s) => s.is_active).length
      const activeListings = state.supplierListings.filter((l) => {
        if (!l.is_active) return false
        const sup = state.suppliers.find((s) => s.id === l.supplier_id)
        return Boolean(sup?.is_active)
      }).length

      return {
        total_suppliers: state.suppliers.length,
        active_suppliers: activeSuppliers,
        inactive_suppliers: state.suppliers.length - activeSuppliers,
        total_active_listings: activeListings,
      }
    },

    async createSupplier(
      input: CreateSupplierInput,
      actor: PharmacyActorContext
    ): Promise<SupplierWithCatalog> {
      assertDevelopmentMockMode()
      const parsed = createSupplierSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid supplier details.'
        )
      }

      const data = parsed.data
      if (data.license_number) {
        const dupLic = state.suppliers.find(
          (s) =>
            s.license_number &&
            s.license_number.toLowerCase() ===
              data.license_number!.toLowerCase()
        )
        if (dupLic) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `A supplier with license number ${data.license_number} already exists.`
          )
        }
      }

      const dupName = state.suppliers.find(
        (s) => s.name.toLowerCase() === data.name.toLowerCase()
      )
      if (dupName) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Supplier "${data.name}" already exists.`
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      const created: Supplier = {
        id: generatePreviewUuid(),
        name: data.name,
        contact_person: data.contact_person,
        phone: data.phone,
        email: data.email,
        address: data.address,
        license_number: data.license_number,
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      }
      state.suppliers.push(created)
      return enrichSupplierWithCatalog(created)
    },

    async updateSupplier(
      input: UpdateSupplierInput,
      actor: PharmacyActorContext
    ): Promise<SupplierWithCatalog> {
      assertDevelopmentMockMode()
      const parsed = updateSupplierSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid supplier update details.'
        )
      }

      const data = parsed.data
      const existing = state.suppliers.find((s) => s.id === data.id)
      if (!existing) {
        throw new PharmacyRepositoryError('NOT_FOUND', 'Supplier not found.')
      }

      if (data.license_number) {
        const dupLic = state.suppliers.find(
          (s) =>
            s.id !== existing.id &&
            s.license_number &&
            s.license_number.toLowerCase() ===
              data.license_number!.toLowerCase()
        )
        if (dupLic) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `Another supplier already uses license number ${data.license_number}.`
          )
        }
      }

      rememberActor(actor)
      existing.name = data.name
      existing.contact_person = data.contact_person
      existing.phone = data.phone
      existing.email = data.email
      existing.address = data.address
      existing.license_number = data.license_number
      if (typeof data.is_active === 'boolean') {
        existing.is_active = data.is_active
      }
      existing.updated_at = new Date().toISOString()

      return enrichSupplierWithCatalog(existing)
    },

    async setSupplierActiveStatus(
      input: ToggleSupplierStatusInput,
      actor: PharmacyActorContext
    ): Promise<SupplierWithCatalog> {
      assertDevelopmentMockMode()
      const parsed = toggleSupplierStatusSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid supplier status request.'
        )
      }

      const existing = state.suppliers.find((s) => s.id === parsed.data.id)
      if (!existing) {
        throw new PharmacyRepositoryError('NOT_FOUND', 'Supplier not found.')
      }

      rememberActor(actor)
      existing.is_active = parsed.data.is_active
      existing.updated_at = new Date().toISOString()
      return enrichSupplierWithCatalog(existing)
    },

    async createSupplierListing(
      input: CreateSupplierListingInput,
      actor: PharmacyActorContext
    ): Promise<SupplierMedicineListing> {
      assertDevelopmentMockMode()
      const parsed = createSupplierListingSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid supplier medicine listing.'
        )
      }

      const data = parsed.data
      const supplier = state.suppliers.find((s) => s.id === data.supplier_id)
      if (!supplier) {
        throw new PharmacyRepositoryError('NOT_FOUND', 'Supplier not found.')
      }
      findMedicineOrThrow(data.medicine_id)

      const duplicate = state.supplierListings.find(
        (l) =>
          l.supplier_id === data.supplier_id &&
          l.medicine_id === data.medicine_id
      )
      if (duplicate) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'This supplier already has a listing for the selected medicine. Edit the existing listing instead.'
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      const created = {
        id: generatePreviewUuid(),
        supplier_id: data.supplier_id,
        medicine_id: data.medicine_id,
        unit_price: data.unit_price,
        lead_time_days: data.lead_time_days,
        is_preferred: data.is_preferred,
        is_active: true,
        reported_available_quantity: data.reported_available_quantity,
        availability_status: data.availability_status,
        last_availability_confirmed_at:
          data.availability_status === 'CONFIRMED' ? nowIso : null,
        created_at: nowIso,
        updated_at: nowIso,
      }
      state.supplierListings.push(created)
      return enrichSupplierListing(created)
    },

    async updateSupplierListing(
      input: UpdateSupplierListingInput,
      actor: PharmacyActorContext
    ): Promise<SupplierMedicineListing> {
      assertDevelopmentMockMode()
      const parsed = updateSupplierListingSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid supplier listing update.'
        )
      }

      const data = parsed.data
      const existing = state.supplierListings.find((l) => l.id === data.id)
      if (!existing) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Supplier medicine listing not found.'
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      existing.unit_price = data.unit_price
      existing.lead_time_days = data.lead_time_days
      existing.is_preferred = data.is_preferred
      existing.reported_available_quantity = data.reported_available_quantity
      existing.availability_status = data.availability_status
      if (data.availability_status === 'CONFIRMED') {
        existing.last_availability_confirmed_at = nowIso
      }
      existing.updated_at = nowIso

      return enrichSupplierListing(existing)
    },

    async setSupplierListingActiveStatus(
      input: ToggleSupplierListingStatusInput,
      actor: PharmacyActorContext
    ): Promise<SupplierMedicineListing> {
      assertDevelopmentMockMode()
      const parsed = toggleSupplierListingStatusSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid listing status update.'
        )
      }

      const existing = state.supplierListings.find(
        (l) => l.id === parsed.data.id
      )
      if (!existing) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Supplier medicine listing not found.'
        )
      }

      rememberActor(actor)
      existing.is_active = parsed.data.is_active
      existing.updated_at = new Date().toISOString()
      return enrichSupplierListing(existing)
    },

    // ─── Phase 05: Emergency Medicine Finder & Hospital Procurement ───────────

    async listEmergencyRequests(
      filters: EmergencyQueueFilters = {}
    ): Promise<EmergencyRequestQueueItem[]> {
      assertDevelopmentMockMode()
      const nowMs = Date.now()
      for (const req of state.emergencyRequests) {
        reconcileSingleRequestTimeout(req, nowMs)
      }

      const search = (filters.search ?? '').trim().toLowerCase()
      const statusFilter = filters.status ?? 'all'
      const priorityFilter = filters.priority ?? 'all'
      const modeFilter = filters.fulfillmentMode ?? 'all'

      return state.emergencyRequests
        .map((req) => enrichEmergencyRequest(req, nowMs))
        .filter((req) => {
          if (statusFilter !== 'all' && req.status !== statusFilter) {
            return false
          }
          if (priorityFilter !== 'all' && req.priority !== priorityFilter) {
            return false
          }
          if (modeFilter !== 'all' && req.fulfillment_mode !== modeFilter) {
            return false
          }
          if (search) {
            const refCode = `emf-${req.id.slice(0, 8)}`.toLowerCase()
            const haystack = [
              refCode,
              req.id,
              req.medicine_name,
              req.reason,
              req.requested_by_name,
              req.selected_supplier_name ?? '',
              req.active_partner_store_name ?? '',
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort(
          (a, b) =>
            Date.parse(b.created_at) - Date.parse(a.created_at) ||
            b.id.localeCompare(a.id)
        )
    },

    async getEmergencyRequestById(
      requestId: string
    ): Promise<EmergencyRequestDetail | null> {
      assertDevelopmentMockMode()
      const req = state.emergencyRequests.find((r) => r.id === requestId)
      if (!req) return null
      const nowMs = Date.now()
      reconcileSingleRequestTimeout(req, nowMs)
      return enrichEmergencyRequest(req, nowMs)
    },

    async getEmergencyQueueSummary(): Promise<EmergencyQueueSummary> {
      assertDevelopmentMockMode()
      const nowMs = Date.now()
      let activeUnresolved = 0
      let pending = 0
      let accepted = 0
      let partiallyFulfilled = 0
      let fulfilled = 0
      let criticalActive = 0
      let nearbyPickupActive = 0
      let unresolvedHopping = 0

      for (const req of state.emergencyRequests) {
        reconcileSingleRequestTimeout(req, nowMs)
        const hopping = state.emergencyHoppingMeta[req.id]
        if (ACTIVE_EMF_STATUSES.has(req.status)) {
          activeUnresolved += 1
          if (req.priority === 'CRITICAL') criticalActive += 1
          if (hopping?.fulfillment_mode === 'NEARBY_STORE_PICKUP') {
            nearbyPickupActive += 1
          }
        }
        if (hopping?.operational_status === 'UNRESOLVED') {
          unresolvedHopping += 1
        }
        if (req.status === 'PENDING') pending += 1
        else if (req.status === 'ACCEPTED') accepted += 1
        else if (req.status === 'PARTIALLY_FULFILLED') partiallyFulfilled += 1
        else if (req.status === 'FULFILLED') fulfilled += 1
      }

      return {
        total_requests: state.emergencyRequests.length,
        active_unresolved_count: activeUnresolved,
        pending_count: pending,
        accepted_count: accepted,
        partially_fulfilled_count: partiallyFulfilled,
        fulfilled_count: fulfilled,
        critical_active_count: criticalActive,
        nearby_pickup_active_count: nearbyPickupActive,
        unresolved_hopping_count: unresolvedHopping,
      }
    },

    async createEmergencyRequest(
      input: CreateEmergencyRequestInput,
      actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      assertDevelopmentMockMode()
      const parsed = createEmergencyRequestSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid emergency request details.'
        )
      }

      const data = parsed.data
      const medicine = findMedicineOrThrow(data.medicine_id)
      if (!medicine.is_active) {
        throw new PharmacyRepositoryError(
          'INACTIVE_MEDICINE',
          'Cannot create an emergency request for an inactive medicine.'
        )
      }

      // Server-side revalidation of optional prescription/item link + duplicate prevention
      let verifiedRxId: string | null = null
      let verifiedRxItemId: string | null = null

      if (data.linked_prescription_id || data.linked_prescription_item_id) {
        const rx = state.prescriptions.find(
          (r) => r.summary.prescription_id === data.linked_prescription_id
        )
        if (!rx) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Linked prescription could not be verified.'
          )
        }
        verifiedRxId = rx.summary.prescription_id

        if (data.linked_prescription_item_id) {
          const rxItem = rx.items.find(
            (i) => i.item_id === data.linked_prescription_item_id
          )
          if (!rxItem || rxItem.medicine_id !== data.medicine_id) {
            throw new PharmacyRepositoryError(
              'VALIDATION_ERROR',
              'Linked prescription item does not match the requested medicine.'
            )
          }
          const existingActiveId = findActiveEmfRequestForPrescriptionItem(
            rxItem.item_id
          )
          if (existingActiveId) {
            throw new PharmacyRepositoryError(
              'CONFLICT',
              'An active emergency request already exists for this unresolved prescription item.'
            )
          }
          verifiedRxItemId = rxItem.item_id
        }
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      const created: EmergencyRequest = {
        id: generatePreviewUuid(),
        requested_by: actor.userId,
        medicine_id: data.medicine_id,
        quantity_needed: data.quantity_needed,
        quantity_fulfilled: 0,
        priority: data.priority,
        status: 'PENDING',
        reason: data.reason,
        needed_by: data.needed_by,
        created_at: nowIso,
        updated_at: nowIso,
      }

      state.emergencyRequests.push(created)
      state.emergencyRequestMeta[created.id] = {
        linked_prescription_id: verifiedRxId,
        linked_prescription_item_id: verifiedRxItemId,
        selected_supplier_id: null,
        procurement_reference: null,
      }
      state.emergencyEvents.push({
        id: generatePreviewUuid(),
        request_id: created.id,
        supplier_id: null,
        event_type: 'CREATED',
        quantity: created.quantity_needed,
        notes: data.reason,
        performed_by: actor.userId,
        created_at: nowIso,
        previous_status: null,
        new_status: 'PENDING',
        procurement_reference: null,
      })

      return enrichEmergencyRequest(created)
    },

    async recordSupplierConfirmation(
      input: RecordSupplierConfirmationInput,
      actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      assertDevelopmentMockMode()
      const parsed = recordSupplierConfirmationSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid supplier confirmation.'
        )
      }

      const data = parsed.data
      const req = state.emergencyRequests.find((r) => r.id === data.request_id)
      if (!req) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Emergency request not found.'
        )
      }

      if (!ACTIVE_EMF_STATUSES.has(req.status)) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Cannot update supplier confirmation for a ${req.status} request.`
        )
      }

      const supplier = state.suppliers.find((s) => s.id === data.supplier_id)
      if (!supplier || !supplier.is_active) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Selected supplier is inactive or was not found.'
        )
      }

      const listing = state.supplierListings.find(
        (l) =>
          l.supplier_id === supplier.id &&
          l.medicine_id === req.medicine_id &&
          l.is_active
      )
      if (!listing) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          'Selected supplier does not have an active listing for this exact medicine.'
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      const previousStatus = req.status
      const meta = state.emergencyRequestMeta[req.id] ?? {
        linked_prescription_id: null,
        linked_prescription_item_id: null,
        selected_supplier_id: null,
        procurement_reference: null,
      }
      state.emergencyRequestMeta[req.id] = meta

      let newStatus: EmergencyRequestStatus = previousStatus

      if (data.action === 'CONFIRMED') {
        const confirmedQty =
          data.confirmed_quantity ?? listing.reported_available_quantity
        if (confirmedQty <= 0) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'Supplier must confirm a positive available quantity.'
          )
        }
        listing.reported_available_quantity = confirmedQty
        listing.availability_status = 'CONFIRMED'
        listing.last_availability_confirmed_at = nowIso
        listing.updated_at = nowIso

        meta.selected_supplier_id = supplier.id
        if (req.status === 'PENDING') {
          req.status = 'ACCEPTED'
          newStatus = 'ACCEPTED'
        }
        req.updated_at = nowIso
      } else if (data.action === 'REJECTED') {
        if (meta.selected_supplier_id === supplier.id) {
          meta.selected_supplier_id = null
          if (req.status === 'ACCEPTED' && req.quantity_fulfilled === 0) {
            req.status = 'PENDING'
            newStatus = 'PENDING'
          }
          req.updated_at = nowIso
        }
      }

      state.emergencyEvents.push({
        id: generatePreviewUuid(),
        request_id: req.id,
        supplier_id: supplier.id,
        event_type: data.action,
        quantity: data.confirmed_quantity ?? null,
        notes: data.notes,
        performed_by: actor.userId,
        created_at: nowIso,
        previous_status: previousStatus,
        new_status: newStatus,
        procurement_reference: null,
      })

      return enrichEmergencyRequest(req)
    },

    async receiveEmergencyProcurement(
      input: ReceiveEmergencyProcurementInput,
      actor: PharmacyActorContext
    ): Promise<ReceiveEmergencyProcurementResult> {
      assertDevelopmentMockMode()
      const parsed = receiveEmergencyProcurementSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid procurement receipt details.'
        )
      }

      const data = parsed.data
      if (inFlightProcurementRequestIds.has(data.request_id)) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'Procurement receipt is already in progress for this request.'
        )
      }

      inFlightProcurementRequestIds.add(data.request_id)
      try {
        // ── PHASE 1: FULL VALIDATION BEFORE ANY MUTATION ──
        const req = state.emergencyRequests.find((r) => r.id === data.request_id)
        if (!req) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Emergency request not found.'
          )
        }

        if (
          state.emergencyHoppingMeta[req.id]?.fulfillment_mode ===
          'NEARBY_STORE_PICKUP'
        ) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'External Nearby Store Pickup requests cannot receive hospital procurement stock.'
          )
        }

        if (req.status !== 'ACCEPTED' && req.status !== 'PARTIALLY_FULFILLED') {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `Procurement receipt requires a confirmed supplier (status ACCEPTED or PARTIALLY_FULFILLED). Current status: ${req.status}.`
          )
        }

        if (req.medicine_id !== data.medicine_id) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'Received medicine does not match the emergency request medicine.'
          )
        }

        const medicine = findMedicineOrThrow(data.medicine_id)
        if (!medicine.is_active) {
          throw new PharmacyRepositoryError(
            'INACTIVE_MEDICINE',
            'Cannot receive procurement stock for an inactive medicine.'
          )
        }

        const supplier = state.suppliers.find(
          (s) => s.id === data.supplier_id && s.is_active
        )
        if (!supplier) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Selected supplier is inactive or was not found.'
          )
        }

        const remaining = req.quantity_needed - req.quantity_fulfilled
        if (data.quantity > remaining) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            `Received quantity (${data.quantity}) exceeds remaining needed quantity (${remaining}).`
          )
        }

        const dupProcurementRef = state.emergencyEvents.some(
          (e) =>
            e.event_type === 'RECEIVED' &&
            e.procurement_reference &&
            e.procurement_reference.toLowerCase() ===
              data.procurement_reference.toLowerCase()
        )
        if (dupProcurementRef) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `Procurement reference ${data.procurement_reference} has already been received.`
          )
        }

        const dupBatch = state.batches.find(
          (b) =>
            b.medicine_id === data.medicine_id &&
            b.batch_number.toLowerCase() === data.batch_number.toLowerCase()
        )
        if (dupBatch) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `Batch ${data.batch_number} already exists for ${medicine.name}.`
          )
        }

        // ── PHASE 2: ATOMIC COMMIT ──
        rememberActor(actor)
        const nowIso = new Date().toISOString()
        const previousStatus = req.status

        const newBatch: InventoryBatch = {
          id: generatePreviewUuid(),
          medicine_id: data.medicine_id,
          batch_number: data.batch_number,
          quantity: data.quantity,
          unit_cost: data.unit_cost,
          selling_price: data.selling_price,
          manufacture_date: data.manufacture_date,
          expiry_date: data.expiry_date,
          supplier_id: supplier.id,
          received_at: nowIso,
          created_at: nowIso,
          updated_at: nowIso,
        }

        const newTxn: StockTransaction = {
          id: generatePreviewUuid(),
          medicine_id: data.medicine_id,
          batch_id: newBatch.id,
          transaction_type: 'IN',
          quantity: Math.abs(data.quantity),
          reference_id: req.id,
          reference_type: 'emergency_request',
          performed_by: actor.userId,
          notes:
            data.notes ??
            `Emergency procurement receipt (${data.procurement_reference}) from ${supplier.name}`,
          transacted_at: nowIso,
          created_at: nowIso,
        }

        const nextFulfilled = req.quantity_fulfilled + data.quantity
        const nextStatus: EmergencyRequestStatus =
          nextFulfilled >= req.quantity_needed
            ? 'FULFILLED'
            : 'PARTIALLY_FULFILLED'

        state.batches.push(newBatch)
        state.transactions.push(newTxn)

        req.quantity_fulfilled = nextFulfilled
        req.status = nextStatus
        req.updated_at = nowIso

        const meta = state.emergencyRequestMeta[req.id] ?? {
          linked_prescription_id: null,
          linked_prescription_item_id: null,
          selected_supplier_id: supplier.id,
          procurement_reference: null,
        }
        meta.selected_supplier_id = supplier.id
        meta.procurement_reference = data.procurement_reference
        state.emergencyRequestMeta[req.id] = meta

        state.emergencyEvents.push({
          id: generatePreviewUuid(),
          request_id: req.id,
          supplier_id: supplier.id,
          event_type: 'RECEIVED',
          quantity: data.quantity,
          notes:
            data.notes ??
            `Received ${data.quantity} ${medicine.unit} (Batch ${data.batch_number}) from ${supplier.name}.`,
          performed_by: actor.userId,
          created_at: nowIso,
          previous_status: previousStatus,
          new_status: nextStatus,
          procurement_reference: data.procurement_reference,
        })

        return {
          request: enrichEmergencyRequest(req),
          batch: { ...newBatch },
          transaction: { ...newTxn },
        }
      } finally {
        inFlightProcurementRequestIds.delete(data.request_id)
      }
    },

    async cancelEmergencyRequest(
      input: CancelEmergencyRequestInput,
      actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      assertDevelopmentMockMode()
      const parsed = cancelEmergencyRequestSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid cancellation request.'
        )
      }

      const req = state.emergencyRequests.find(
        (r) => r.id === parsed.data.request_id
      )
      if (!req) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Emergency request not found.'
        )
      }

      if (!ACTIVE_EMF_STATUSES.has(req.status)) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Cannot cancel an emergency request with status ${req.status}.`
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      const previousStatus = req.status
      req.status = 'CANCELLED'
      req.updated_at = nowIso

      // If Nearby Store Pickup request: cancel active offer and release any reserved external store stock
      const hopping = state.emergencyHoppingMeta[req.id]
      if (hopping) {
        for (const attempt of hopping.attempts) {
          if (attempt.result === 'PENDING_RESPONSE') {
            attempt.result = 'CANCELLED'
            attempt.responded_at = nowIso
            attempt.reason = `Request cancelled by staff: ${parsed.data.notes}`
          }
        }
        releasePartnerStoreReservation(req, hopping)
        hopping.current_store_id = null
        hopping.current_offer_expires_at = null
        hopping.operational_status = 'CANCELLED'
      }

      state.emergencyEvents.push({
        id: generatePreviewUuid(),
        request_id: req.id,
        supplier_id: null,
        event_type: 'CANCELLED',
        quantity: null,
        notes: parsed.data.notes,
        performed_by: actor.userId,
        created_at: nowIso,
        previous_status: previousStatus,
        new_status: 'CANCELLED',
        procurement_reference: null,
      })

      return enrichEmergencyRequest(req)
    },

    // ─── Phase 05C: Smart EMF Nearby-Store Hopping & Partner Store Simulator ──

    async listPartnerMedicalStores(): Promise<PartnerMedicalStore[]> {
      assertDevelopmentMockMode()
      return state.partnerStores.map((store) => ({
        ...store,
        supported_categories: [...store.supported_categories],
        inventory: store.inventory.map((i) => ({ ...i })),
      }))
    },

    async getPartnerStoreSimulatorOverview(
      storeId?: string,
      nowMs: number = Date.now()
    ): Promise<PartnerStoreSimulatorOverview> {
      assertDevelopmentMockMode()
      for (const req of state.emergencyRequests) {
        reconcileSingleRequestTimeout(req, nowMs)
      }

      const activeStores = state.partnerStores.filter((s) => s.is_active)
      const selectedStore =
        state.partnerStores.find((s) => s.id === storeId) ??
        activeStores[0] ??
        state.partnerStores[0]
      const selectedStoreId = selectedStore?.id ?? ''

      const incomingOffers: PartnerStoreSimulatorOverview['incoming_offers'] = []
      const activeAccepted: PartnerStoreSimulatorOverview['active_accepted'] = []
      const completedRequests: PartnerStoreSimulatorOverview['completed_requests'] =
        []

      for (const req of state.emergencyRequests) {
        const hopping = state.emergencyHoppingMeta[req.id]
        if (!hopping || hopping.fulfillment_mode !== 'NEARBY_STORE_PICKUP') {
          continue
        }

        const refCode = `EMF-${req.id.slice(0, 8).toUpperCase()}`

        if (
          hopping.operational_status === 'AWAITING_STORE_RESPONSE' &&
          hopping.current_store_id === selectedStoreId
        ) {
          const activeAttempt = hopping.attempts.find(
            (a) =>
              a.store_id === selectedStoreId && a.result === 'PENDING_RESPONSE'
          )
          const invItem = selectedStore?.inventory.find(
            (i) => i.item_key === hopping.item_key
          )
          if (activeAttempt) {
            incomingOffers.push({
              request_id: req.id,
              request_reference: refCode,
              item_name: hopping.item_name,
              item_category: hopping.item_category,
              quantity_needed: req.quantity_needed,
              unit: hopping.item_unit,
              priority: req.priority,
              requires_prescription: hopping.requires_prescription,
              attempt_number: activeAttempt.attempt_number,
              offered_at: activeAttempt.offered_at,
              expires_at: activeAttempt.expires_at,
              remaining_response_seconds:
                computeRemainingResponseSeconds(
                  activeAttempt.expires_at,
                  nowMs
                ) ?? 0,
              store_available_quantity: invItem?.available_quantity ?? 0,
            })
          }
        } else if (
          hopping.accepted_store_id === selectedStoreId &&
          (hopping.operational_status === 'ACCEPTED' ||
            hopping.operational_status === 'PACKING' ||
            hopping.operational_status === 'READY_FOR_PICKUP')
        ) {
          const handoff = buildPatientPickupHandoff(req, hopping)
          const otpExpiresMs = hopping.pickup_otp_expires_at
            ? Date.parse(hopping.pickup_otp_expires_at)
            : null
          const isOtpExpired =
            hopping.operational_status === 'READY_FOR_PICKUP' &&
            otpExpiresMs !== null &&
            !Number.isNaN(otpExpiresMs) &&
            nowMs >= otpExpiresMs
          const attemptsRemaining =
            hopping.operational_status === 'READY_FOR_PICKUP'
              ? Math.max(
                  0,
                  hopping.pickup_otp_max_attempts - hopping.pickup_otp_attempts
                )
              : null

          activeAccepted.push({
            request_id: req.id,
            request_reference: refCode,
            item_name: hopping.item_name,
            item_category: hopping.item_category,
            quantity_needed: req.quantity_needed,
            unit: hopping.item_unit,
            priority: req.priority,
            requires_prescription: hopping.requires_prescription,
            prescription_verified: hopping.prescription_verified_for_pickup,
            prescription_verified_at: hopping.prescription_verified_at,
            operational_status: hopping.operational_status,
            collection_reference: handoff?.collection_reference ?? null,
            otp_expires_at:
              hopping.operational_status === 'READY_FOR_PICKUP'
                ? hopping.pickup_otp_expires_at
                : null,
            otp_attempts_remaining: attemptsRemaining,
            otp_max_attempts:
              hopping.operational_status === 'READY_FOR_PICKUP'
                ? hopping.pickup_otp_max_attempts
                : null,
            otp_is_expired: isOtpExpired,
            otp_is_locked:
              hopping.operational_status === 'READY_FOR_PICKUP' &&
              hopping.pickup_otp_attempts >= hopping.pickup_otp_max_attempts,
            patient_name: hopping.patient_name,
            attendant_name: hopping.attendant_name,
            updated_at: req.updated_at,
          })
        } else if (
          hopping.accepted_store_id === selectedStoreId &&
          hopping.operational_status === 'COLLECTED'
        ) {
          completedRequests.push({
            request_id: req.id,
            request_reference: refCode,
            item_name: hopping.item_name,
            quantity_needed: req.quantity_needed,
            unit: hopping.item_unit,
            requires_prescription: hopping.requires_prescription,
            prescription_verified: hopping.prescription_verified_for_pickup,
            patient_name: hopping.patient_name,
            attendant_name: hopping.attendant_name,
            collected_by_type: hopping.collected_by_type,
            collected_by_name: hopping.collected_by_name,
            collected_at: hopping.collected_at,
          })
        }
      }

      return {
        hospital_location: { ...FICTIONAL_HOSPITAL_LOCATION },
        stores: state.partnerStores.map((store) => ({
          ...store,
          supported_categories: [...store.supported_categories],
          inventory: store.inventory.map((i) => ({ ...i })),
        })),
        selected_store_id: selectedStoreId,
        incoming_offers: incomingOffers,
        active_accepted: activeAccepted,
        completed_requests: completedRequests,
      }
    },

    async createNearbyPickupRequest(
      input: CreateNearbyPickupRequestInput,
      actor: PharmacyActorContext,
      nowMs: number = Date.now()
    ): Promise<EmergencyRequestDetail> {
      assertDevelopmentMockMode()
      const parsed = createNearbyPickupRequestSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ??
            'Invalid nearby medical store pickup request.'
        )
      }

      const data = parsed.data
      let itemName = ''
      let itemUnit = 'units'
      let requiresPrescription = false
      let resolvedMedicineId = data.item_key

      if (data.item_category === 'MEDICINE') {
        const medicine = findMedicineOrThrow(data.item_key)
        if (!medicine.is_active) {
          throw new PharmacyRepositoryError(
            'INACTIVE_MEDICINE',
            'Cannot create an emergency pickup request for an inactive medicine.'
          )
        }
        itemName = medicine.name
        itemUnit = medicine.unit
        requiresPrescription = medicine.requires_prescription
        resolvedMedicineId = medicine.id
      } else {
        const equip = getPreviewEquipmentCatalogItem(data.item_key)
        if (!equip || equip.category !== data.item_category) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Selected medical equipment or supply item was not found in the preview catalog.'
          )
        }
        itemName = equip.name
        itemUnit = equip.unit
        requiresPrescription = false
        resolvedMedicineId = equip.id
      }

      // Server-side revalidation of optional prescription link + duplicate prevention
      let verifiedRxId: string | null = null
      let verifiedRxItemId: string | null = null
      let resolvedPatientId: string | null = data.patient_id ?? null
      let resolvedPatientName: string | null = null
      let resolvedAttendant: string | null = data.attendant_name ?? null

      if (data.linked_prescription_id || data.linked_prescription_item_id) {
        if (data.item_category !== 'MEDICINE') {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'Prescription linkage is only supported for medicine requests.'
          )
        }
        const rx = state.prescriptions.find(
          (r) => r.summary.prescription_id === data.linked_prescription_id
        )
        if (!rx) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Linked prescription could not be verified.'
          )
        }
        verifiedRxId = rx.summary.prescription_id
        resolvedPatientId = resolvedPatientId ?? rx.summary.patient_id
        resolvedPatientName = rx.summary.patient_name
        const packMeta = state.prescriptionPacking[rx.summary.prescription_id]
        if (!resolvedAttendant && packMeta?.attendant_name) {
          resolvedAttendant = packMeta.attendant_name
        }

        if (data.linked_prescription_item_id) {
          const rxItem = rx.items.find(
            (i) => i.item_id === data.linked_prescription_item_id
          )
          if (!rxItem || rxItem.medicine_id !== data.item_key) {
            throw new PharmacyRepositoryError(
              'VALIDATION_ERROR',
              'Linked prescription item does not match the requested medicine.'
            )
          }
          const existingActiveId = findActiveEmfRequestForPrescriptionItem(
            rxItem.item_id
          )
          if (existingActiveId) {
            throw new PharmacyRepositoryError(
              'CONFLICT',
              'An active emergency request already exists for this unresolved prescription item.'
            )
          }
          verifiedRxItemId = rxItem.item_id
        }
      }

      rememberActor(actor)
      const nowIso = new Date(nowMs).toISOString()
      const searchRadiusKm =
        data.search_radius_km ??
        FICTIONAL_HOSPITAL_LOCATION.default_search_radius_km
      const timeoutSeconds =
        data.response_timeout_seconds ??
        FICTIONAL_HOSPITAL_LOCATION.default_response_timeout_seconds

      const created: EmergencyRequest = {
        id: generatePreviewUuid(),
        requested_by: actor.userId,
        medicine_id: resolvedMedicineId,
        quantity_needed: data.quantity_needed,
        quantity_fulfilled: 0,
        priority: data.priority,
        status: 'PENDING',
        reason: data.reason,
        needed_by: null,
        created_at: nowIso,
        updated_at: nowIso,
      }

      const hoppingState: MockPharmacyState['emergencyHoppingMeta'][string] = {
        fulfillment_mode: 'NEARBY_STORE_PICKUP',
        item_category: data.item_category,
        item_key: data.item_key,
        item_name: itemName,
        item_unit: itemUnit,
        requires_prescription: requiresPrescription,
        operational_status: 'SEARCHING',
        search_radius_km: searchRadiusKm,
        expanded_radius_used: false,
        response_timeout_seconds: timeoutSeconds,
        current_store_id: null,
        current_offer_expires_at: null,
        accepted_store_id: null,
        stock_reserved: false,
        prescription_verified_for_pickup: false,
        prescription_verified_at: null,
        collected_at: null,
        collected_by_type: null,
        collected_by_name: null,
        patient_name: resolvedPatientName,
        attendant_name: resolvedAttendant,
        patient_id: resolvedPatientId,
        attempts: [],
        pickup_otp_hash: null,
        pickup_otp_salt: null,
        pickup_otp_expires_at: null,
        pickup_otp_attempts: 0,
        pickup_otp_max_attempts: PREVIEW_PICKUP_OTP_MAX_ATTEMPTS,
        pickup_otp_used_at: null,
        pickup_otp_preview_plaintext: null,
      }

      state.emergencyRequests.push(created)
      state.emergencyRequestMeta[created.id] = {
        linked_prescription_id: verifiedRxId,
        linked_prescription_item_id: verifiedRxItemId,
        selected_supplier_id: null,
        procurement_reference: null,
      }
      state.emergencyHoppingMeta[created.id] = hoppingState

      state.emergencyEvents.push({
        id: generatePreviewUuid(),
        request_id: created.id,
        supplier_id: null,
        event_type: 'CREATED',
        quantity: created.quantity_needed,
        notes: `Nearby Medical Store Pickup initiated for ${itemName} (${created.quantity_needed} ${itemUnit}, radius ${searchRadiusKm} km, timeout ${timeoutSeconds}s). ${data.reason}`,
        performed_by: actor.userId,
        created_at: nowIso,
        previous_status: null,
        new_status: 'PENDING',
        procurement_reference: null,
      })

      // Automatically dispatch to nearest eligible partner medical store
      dispatchNextNearestStore(created, hoppingState, actor.userId, nowMs)

      return enrichEmergencyRequest(created, nowMs)
    },

    async reconcileEmergencyRequestTimeouts(
      requestId?: string,
      nowMs: number = Date.now()
    ): Promise<number> {
      assertDevelopmentMockMode()
      let transitioned = 0
      for (const req of state.emergencyRequests) {
        if (requestId && req.id !== requestId) continue
        if (reconcileSingleRequestTimeout(req, nowMs)) {
          transitioned += 1
        }
      }
      return transitioned
    },

    async simulateEmergencyOfferTimeout(
      requestId: string,
      actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      assertDevelopmentMockMode()
      const req = state.emergencyRequests.find((r) => r.id === requestId)
      if (!req) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Emergency request not found.'
        )
      }
      const hopping = state.emergencyHoppingMeta[req.id]
      if (!hopping || hopping.fulfillment_mode !== 'NEARBY_STORE_PICKUP') {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          'Timeout simulation applies only to Nearby Medical Store Pickup requests.'
        )
      }
      if (
        hopping.operational_status !== 'AWAITING_STORE_RESPONSE' ||
        !hopping.current_offer_expires_at
      ) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'No active partner store offer is currently awaiting response.'
        )
      }

      rememberActor(actor)
      const simulatedNowMs = Math.max(
        Date.now(),
        Date.parse(hopping.current_offer_expires_at) + 1000
      )
      reconcileSingleRequestTimeout(req, simulatedNowMs, actor.userId)
      return enrichEmergencyRequest(req, simulatedNowMs)
    },

    async respondToPartnerStoreOffer(
      input: PartnerStoreRespondInput,
      actor: PharmacyActorContext,
      nowMs: number = Date.now()
    ): Promise<EmergencyRequestDetail> {
      assertDevelopmentMockMode()
      const parsed = partnerStoreRespondSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid partner store response.'
        )
      }

      const data = parsed.data
      if (inFlightPickupRequestIds.has(data.request_id)) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'Another store response or update is already in progress for this request.'
        )
      }

      inFlightPickupRequestIds.add(data.request_id)
      try {
        const req = state.emergencyRequests.find((r) => r.id === data.request_id)
        if (!req) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Emergency request not found.'
          )
        }
        const hopping = state.emergencyHoppingMeta[req.id]
        if (!hopping || hopping.fulfillment_mode !== 'NEARBY_STORE_PICKUP') {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'This emergency request is not using Nearby Medical Store Pickup.'
          )
        }

        // Server-authoritative timeout check BEFORE accepting any response
        const timedOut = reconcileSingleRequestTimeout(req, nowMs, actor.userId)
        if (timedOut) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            'This store offer has already expired and progressed to the next nearest store.'
          )
        }

        if (hopping.operational_status !== 'AWAITING_STORE_RESPONSE') {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `Request is not awaiting store response (current state: ${hopping.operational_status}).`
          )
        }

        if (hopping.current_store_id !== data.store_id) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            'Only the store currently holding the active offer may respond.'
          )
        }

        if (
          hopping.current_offer_expires_at &&
          nowMs >= Date.parse(hopping.current_offer_expires_at)
        ) {
          reconcileSingleRequestTimeout(req, nowMs, actor.userId)
          throw new PharmacyRepositoryError(
            'CONFLICT',
            'Late response rejected: the offer window has expired.'
          )
        }

        const store = state.partnerStores.find((s) => s.id === data.store_id)
        if (!store || !store.is_active) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Active partner medical store not found.'
          )
        }

        const activeAttempt = hopping.attempts.find(
          (a) => a.store_id === data.store_id && a.result === 'PENDING_RESPONSE'
        )
        if (!activeAttempt) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            'Active offer attempt record was already finalized.'
          )
        }

        rememberActor(actor)
        const nowIso = new Date(nowMs).toISOString()

        if (data.decision === 'ACCEPT') {
          // Atomic validation + stock reservation in external partner store inventory
          const invItem = store.inventory.find(
            (i) => i.item_key === hopping.item_key
          )
          if (!invItem || invItem.available_quantity < req.quantity_needed) {
            throw new PharmacyRepositoryError(
              'INSUFFICIENT_STOCK',
              `${store.name} does not have sufficient unreserved stock (${invItem?.available_quantity ?? 0} available, ${req.quantity_needed} required). Report insufficient stock to hop to the next store.`
            )
          }

          // Commit atomic reservation (external store inventory ONLY — never hospital inventory!)
          invItem.available_quantity -= req.quantity_needed
          invItem.reserved_quantity += req.quantity_needed

          activeAttempt.result = 'ACCEPTED'
          activeAttempt.responded_at = nowIso
          activeAttempt.reason =
            data.notes ?? 'Confirmed sufficient stock and reserved for pickup.'

          const prevStatus = req.status
          req.status = 'ACCEPTED'
          req.updated_at = nowIso

          hopping.accepted_store_id = store.id
          hopping.stock_reserved = true
          hopping.current_store_id = null
          hopping.current_offer_expires_at = null
          hopping.operational_status = 'ACCEPTED'

          state.emergencyEvents.push({
            id: generatePreviewUuid(),
            request_id: req.id,
            supplier_id: null,
            event_type: 'CONFIRMED',
            quantity: req.quantity_needed,
            notes: `Hop #${activeAttempt.attempt_number} ACCEPTED by ${store.name} (${store.distance_km} km). Reserved ${req.quantity_needed} ${hopping.item_unit} in external store stock. Hopping stopped.`,
            performed_by: actor.userId,
            created_at: nowIso,
            previous_status: prevStatus,
            new_status: 'ACCEPTED',
            procurement_reference: buildCollectionReference(req.id),
          })

          return enrichEmergencyRequest(req, nowMs)
        }

        // REJECT or INSUFFICIENT_STOCK -> automatically hop to next nearest store
        activeAttempt.result =
          data.decision === 'INSUFFICIENT_STOCK'
            ? 'INSUFFICIENT_STOCK'
            : 'REJECTED'
        activeAttempt.responded_at = nowIso
        activeAttempt.reason =
          data.notes ??
          (data.decision === 'INSUFFICIENT_STOCK'
            ? 'Reported insufficient stock for full requested quantity.'
            : 'Store declined request.')

        state.emergencyEvents.push({
          id: generatePreviewUuid(),
          request_id: req.id,
          supplier_id: null,
          event_type: 'REJECTED',
          quantity: null,
          notes: `Hop #${activeAttempt.attempt_number} ${activeAttempt.result} by ${store.name} (${store.distance_km} km): ${activeAttempt.reason} Automatically advancing to next nearest store.`,
          performed_by: actor.userId,
          created_at: nowIso,
          previous_status: req.status,
          new_status: req.status,
          procurement_reference: null,
        })

        dispatchNextNearestStore(req, hopping, actor.userId, nowMs)
        return enrichEmergencyRequest(req, nowMs)
      } finally {
        inFlightPickupRequestIds.delete(data.request_id)
      }
    },

    async updatePartnerStorePackingStatus(
      input: PartnerStoreUpdatePackingInput,
      actor: PharmacyActorContext,
      nowMs: number = Date.now()
    ): Promise<EmergencyRequestDetail> {
      assertDevelopmentMockMode()
      const parsed = partnerStoreUpdatePackingSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid partner store packing update.'
        )
      }

      const data = parsed.data
      if (inFlightPickupRequestIds.has(data.request_id)) {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          'Another update is already in progress for this pickup request.'
        )
      }

      inFlightPickupRequestIds.add(data.request_id)
      try {
        const req = state.emergencyRequests.find((r) => r.id === data.request_id)
        if (!req) {
          throw new PharmacyRepositoryError(
            'NOT_FOUND',
            'Emergency request not found.'
          )
        }
        const hopping = state.emergencyHoppingMeta[req.id]
        if (!hopping || hopping.fulfillment_mode !== 'NEARBY_STORE_PICKUP') {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'This emergency request is not a Nearby Medical Store Pickup request.'
          )
        }
        if (hopping.accepted_store_id !== data.store_id) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            'Only the accepted partner store may update packing and collection state.'
          )
        }

        const store = state.partnerStores.find((s) => s.id === data.store_id)
        if (!store) {
          throw new PharmacyRepositoryError('NOT_FOUND', 'Partner store not found.')
        }

        rememberActor(actor)
        const nowIso = new Date(nowMs).toISOString()

        if (data.action === 'RECORD_PRESCRIPTION_VERIFICATION') {
          if (!hopping.requires_prescription) {
            throw new PharmacyRepositoryError(
              'VALIDATION_ERROR',
              'Prescription verification is only required for prescription-only medicines.'
            )
          }
          if (
            hopping.operational_status !== 'ACCEPTED' &&
            hopping.operational_status !== 'PACKING' &&
            hopping.operational_status !== 'READY_FOR_PICKUP'
          ) {
            throw new PharmacyRepositoryError(
              'CONFLICT',
              `Cannot record prescription verification from state ${hopping.operational_status}.`
            )
          }
          if (!data.prescription_verified) {
            throw new PharmacyRepositoryError(
              'VALIDATION_ERROR',
              'Explicit partner pharmacist confirmation is required to record prescription verification.'
            )
          }
          if (!hopping.prescription_verified_for_pickup) {
            hopping.prescription_verified_for_pickup = true
            hopping.prescription_verified_at = nowIso
            req.updated_at = nowIso
            state.emergencyEvents.push({
              id: generatePreviewUuid(),
              request_id: req.id,
              supplier_id: null,
              event_type: 'CONFIRMED',
              quantity: req.quantity_needed,
              notes:
                data.notes ??
                `Partner pharmacist at ${store.name} explicitly verified prescription for ${hopping.item_name} (${hopping.operational_status}).`,
              performed_by: actor.userId,
              created_at: nowIso,
              previous_status: req.status,
              new_status: req.status,
              procurement_reference: buildCollectionReference(req.id),
            })
          }
          return enrichEmergencyRequest(req, nowMs)
        }

        if (data.action === 'START_PACKING') {
          if (hopping.operational_status !== 'ACCEPTED') {
            throw new PharmacyRepositoryError(
              'CONFLICT',
              `Cannot start packing from state ${hopping.operational_status}.`
            )
          }
          if (hopping.requires_prescription && data.prescription_verified) {
            hopping.prescription_verified_for_pickup = true
            hopping.prescription_verified_at = nowIso
          }
          hopping.operational_status = 'PACKING'
          req.updated_at = nowIso
          state.emergencyEvents.push({
            id: generatePreviewUuid(),
            request_id: req.id,
            supplier_id: null,
            event_type: 'DISPATCHED',
            quantity: req.quantity_needed,
            notes:
              data.notes ??
              `${store.name} started packing ${req.quantity_needed} ${hopping.item_unit} of ${hopping.item_name}.${hopping.prescription_verified_for_pickup ? ' Prescription verified by partner pharmacist.' : ''}`,
            performed_by: actor.userId,
            created_at: nowIso,
            previous_status: req.status,
            new_status: req.status,
            procurement_reference: buildCollectionReference(req.id),
          })
          return enrichEmergencyRequest(req, nowMs)
        }

        if (data.action === 'MARK_READY_FOR_PICKUP') {
          if (hopping.operational_status !== 'PACKING') {
            throw new PharmacyRepositoryError(
              'CONFLICT',
              `Cannot mark ready for pickup from state ${hopping.operational_status}.`
            )
          }

          // Persist partner pharmacist prescription verification before Ready for Pickup
          if (hopping.requires_prescription && data.prescription_verified) {
            hopping.prescription_verified_for_pickup = true
            hopping.prescription_verified_at = nowIso
          }
          if (
            hopping.requires_prescription &&
            !hopping.prescription_verified_for_pickup
          ) {
            throw new PharmacyRepositoryError(
              'VALIDATION_ERROR',
              'Partner pharmacist prescription verification is required before marking a prescription-only order Ready for Pickup.'
            )
          }

          // Generate secure 6-digit server-side OTP with 15-min expiry & 5 max attempts
          const generatedOtp = generateServerPickupOtp()
          const otpExpiresAtIso = new Date(
            nowMs + PREVIEW_PICKUP_OTP_EXPIRY_MINUTES * 60 * 1000
          ).toISOString()

          hopping.operational_status = 'READY_FOR_PICKUP'
          hopping.pickup_otp_hash = generatedOtp.hash
          hopping.pickup_otp_salt = generatedOtp.salt
          hopping.pickup_otp_expires_at = otpExpiresAtIso
          hopping.pickup_otp_attempts = 0
          hopping.pickup_otp_max_attempts = PREVIEW_PICKUP_OTP_MAX_ATTEMPTS
          hopping.pickup_otp_used_at = null
          hopping.pickup_otp_preview_plaintext = generatedOtp.otp
          req.updated_at = nowIso

          const collectionRef = buildCollectionReference(req.id)

          // Create preview-only ready-for-pickup notification (NEVER embed OTP in hospital/store event or handoff body)
          const existsNotif = state.previewPickupNotifications.some(
            (n) => n.emergency_request_id === req.id
          )
          if (!existsNotif) {
            state.previewPickupNotifications.unshift({
              id: generatePreviewUuid(),
              emergency_request_id: req.id,
              patient_id: hopping.patient_id,
              title: `Ready for Pickup — ${collectionRef}`,
              body: `${hopping.item_name} (${req.quantity_needed} ${hopping.item_unit}) is packed and ready for collection at ${store.name}, ${store.address}. Present your 6-digit pickup OTP at the store counter.`,
              created_at: nowIso,
              external_delivery_sent: false,
            })
          }

          state.emergencyEvents.push({
            id: generatePreviewUuid(),
            request_id: req.id,
            supplier_id: null,
            event_type: 'DISPATCHED',
            quantity: req.quantity_needed,
            notes:
              data.notes ??
              `${store.name} marked order READY FOR PICKUP (Ref: ${collectionRef}).${hopping.requires_prescription ? ' Prescription verified by partner pharmacist.' : ''} Server-side 6-digit pickup OTP issued (${PREVIEW_PICKUP_OTP_EXPIRY_MINUTES}-min expiry).`,
            performed_by: actor.userId,
            created_at: nowIso,
            previous_status: req.status,
            new_status: req.status,
            procurement_reference: collectionRef,
          })
          return enrichEmergencyRequest(req, nowMs)
        }

        // COMPLETE_COLLECTION — Server-authoritative OTP + persisted Rx verification
        if (hopping.operational_status === 'COLLECTED' || hopping.collected_at) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            'This pickup order has already been collected.'
          )
        }
        if (hopping.operational_status !== 'READY_FOR_PICKUP') {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `Cannot complete collection from state ${hopping.operational_status}. Order must be READY_FOR_PICKUP first.`
          )
        }
        if (
          hopping.requires_prescription &&
          !hopping.prescription_verified_for_pickup
        ) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'Prescription verification must be recorded during acceptance or packing before completing collection.'
          )
        }
        if (!data.pickup_otp) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'A 6-digit pickup OTP is required to complete collection.'
          )
        }
        if (hopping.pickup_otp_used_at) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            'This pickup OTP has already been used.'
          )
        }
        if (
          !hopping.pickup_otp_hash ||
          !hopping.pickup_otp_salt ||
          !hopping.pickup_otp_expires_at
        ) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            'No active pickup OTP was found for this order.'
          )
        }
        if (nowMs >= Date.parse(hopping.pickup_otp_expires_at)) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'Pickup OTP has expired (15-minute validity window elapsed).'
          )
        }
        if (hopping.pickup_otp_attempts >= hopping.pickup_otp_max_attempts) {
          throw new PharmacyRepositoryError(
            'CONFLICT',
            `Maximum OTP verification attempts (${hopping.pickup_otp_max_attempts}) exceeded. Collection is locked.`
          )
        }

        const collectorType = data.collector_type ?? 'PATIENT'
        const resolvedCollectorName =
          data.collector_name?.trim() ||
          (collectorType === 'AUTHORIZED_ATTENDANT'
            ? hopping.attendant_name
            : hopping.patient_name) ||
          null

        if (
          collectorType === 'AUTHORIZED_ATTENDANT' &&
          !resolvedCollectorName
        ) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            'Authorized attendant name is required when collecting as an attendant.'
          )
        }

        const isOtpValid = verifyPickupOtpHash(
          data.pickup_otp,
          hopping.pickup_otp_salt,
          hopping.pickup_otp_hash
        )
        if (!isOtpValid) {
          hopping.pickup_otp_attempts += 1
          const remaining = Math.max(
            0,
            hopping.pickup_otp_max_attempts - hopping.pickup_otp_attempts
          )
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            remaining > 0
              ? `Incorrect pickup OTP. ${remaining} verification ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`
              : `Incorrect pickup OTP. Maximum attempts (${hopping.pickup_otp_max_attempts}) reached — collection is now locked.`
          )
        }

        // Deduct reserved external store stock atomically ONCE (NEVER hospital stock, NEVER hospital invoice)
        const invItem = store.inventory.find(
          (i) => i.item_key === hopping.item_key
        )
        if (invItem && hopping.stock_reserved) {
          if (invItem.reserved_quantity < req.quantity_needed) {
            throw new PharmacyRepositoryError(
              'CONFLICT',
              'Reserved stock mismatch at partner store.'
            )
          }
          invItem.reserved_quantity -= req.quantity_needed
        }

        const prevStatus = req.status
        hopping.pickup_otp_used_at = nowIso
        hopping.pickup_otp_preview_plaintext = null
        hopping.stock_reserved = false
        hopping.collected_at = nowIso
        hopping.collected_by_type = collectorType
        hopping.collected_by_name = resolvedCollectorName
        hopping.operational_status = 'COLLECTED'
        req.quantity_fulfilled = req.quantity_needed
        req.status = 'FULFILLED'
        req.updated_at = nowIso

        const collectorLabel =
          collectorType === 'AUTHORIZED_ATTENDANT'
            ? `Authorized Attendant${resolvedCollectorName ? ` (${resolvedCollectorName})` : ''}`
            : `Patient${resolvedCollectorName ? ` (${resolvedCollectorName})` : ''}`

        state.emergencyEvents.push({
          id: generatePreviewUuid(),
          request_id: req.id,
          supplier_id: null,
          event_type: 'RECEIVED',
          quantity: req.quantity_needed,
          notes:
            data.notes ??
            `OTP-verified external pickup collected at ${store.name} by ${collectorLabel} (Ref: ${buildCollectionReference(req.id)}). External store reserved stock deducted once; hospital inventory and hospital billing untouched.`,
          performed_by: actor.userId,
          created_at: nowIso,
          previous_status: prevStatus,
          new_status: 'FULFILLED',
          procurement_reference: buildCollectionReference(req.id),
        })

        return enrichEmergencyRequest(req, nowMs)
      } finally {
        inFlightPickupRequestIds.delete(data.request_id)
      }
    },

    async getPatientPickupOtpPreview(
      requestId: string,
      nowMs: number = Date.now()
    ): Promise<PatientPickupOtpPreview | null> {
      assertDevelopmentMockMode()
      const req = state.emergencyRequests.find((r) => r.id === requestId)
      if (!req) return null
      const hopping = state.emergencyHoppingMeta[req.id]
      if (!hopping || !hopping.accepted_store_id) return null
      const store = state.partnerStores.find(
        (s) => s.id === hopping.accepted_store_id
      )
      if (!store) return null

      const expiresMs = hopping.pickup_otp_expires_at
        ? Date.parse(hopping.pickup_otp_expires_at)
        : null
      const isExpired =
        expiresMs !== null && !Number.isNaN(expiresMs) && nowMs >= expiresMs
      const isLocked =
        hopping.pickup_otp_attempts >= hopping.pickup_otp_max_attempts
      const isUsed = Boolean(hopping.pickup_otp_used_at)

      return {
        request_id: req.id,
        request_reference: `EMF-${req.id.slice(0, 8).toUpperCase()}`,
        collection_reference: buildCollectionReference(req.id),
        item_name: hopping.item_name,
        quantity: req.quantity_needed,
        unit: hopping.item_unit,
        store_name: store.name,
        store_address: store.address,
        store_phone: store.phone,
        attendant_name: hopping.attendant_name,
        preview_otp_code:
          !isUsed && !isExpired && !isLocked
            ? hopping.pickup_otp_preview_plaintext
            : null,
        otp_expires_at: hopping.pickup_otp_expires_at,
        otp_attempts_used: hopping.pickup_otp_attempts,
        otp_max_attempts: hopping.pickup_otp_max_attempts,
        otp_attempts_remaining: Math.max(
          0,
          hopping.pickup_otp_max_attempts - hopping.pickup_otp_attempts
        ),
        is_used: isUsed,
        is_expired: isExpired,
        is_locked: isLocked,
        external_delivery_sent: false,
        disclaimer:
          'Fictional Patient/Attendant Notification Preview (Development Only) — No real SMS, WhatsApp, or email was delivered. Do not share this OTP until collecting the order at the medical store counter.',
      }
    },

    async expandEmergencySearchRadius(
      input: ExpandEmergencyRadiusInput,
      actor: PharmacyActorContext,
      nowMs: number = Date.now()
    ): Promise<EmergencyRequestDetail> {
      assertDevelopmentMockMode()
      const parsed = expandEmergencyRadiusSchema.safeParse(input)
      if (!parsed.success) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid radius expansion request.'
        )
      }

      const req = state.emergencyRequests.find(
        (r) => r.id === parsed.data.request_id
      )
      if (!req) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Emergency request not found.'
        )
      }
      const hopping = state.emergencyHoppingMeta[req.id]
      if (!hopping || hopping.fulfillment_mode !== 'NEARBY_STORE_PICKUP') {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          'Expanded-radius search applies only to Nearby Medical Store Pickup requests.'
        )
      }
      if (hopping.operational_status !== 'UNRESOLVED') {
        throw new PharmacyRepositoryError(
          'CONFLICT',
          `Expanded-radius search is only available when all stores in the current radius are exhausted (current state: ${hopping.operational_status}).`
        )
      }

      const nextRadius =
        parsed.data.new_radius_km ??
        Math.max(
          hopping.search_radius_km + 5,
          FICTIONAL_HOSPITAL_LOCATION.expanded_search_radius_km
        )

      if (nextRadius <= hopping.search_radius_km) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          `Expanded radius must exceed current ${hopping.search_radius_km} km radius.`
        )
      }

      rememberActor(actor)
      const prevRadius = hopping.search_radius_km
      hopping.search_radius_km = nextRadius
      hopping.expanded_radius_used = true
      hopping.operational_status = 'SEARCHING'

      const nowIso = new Date(nowMs).toISOString()
      state.emergencyEvents.push({
        id: generatePreviewUuid(),
        request_id: req.id,
        supplier_id: null,
        event_type: 'CONTACTED',
        quantity: null,
        notes: `Search radius expanded from ${prevRadius} km to ${nextRadius} km by ${actor.fullName}. Continuing nearest-first routing without repeating previously attempted stores.`,
        performed_by: actor.userId,
        created_at: nowIso,
        previous_status: req.status,
        new_status: req.status,
        procurement_reference: null,
      })

      dispatchNextNearestStore(req, hopping, actor.userId, nowMs)
      return enrichEmergencyRequest(req, nowMs)
    },

    async listPatientPickupHandoffs(
      patientId?: string
    ): Promise<PatientPickupHandoff[]> {
      assertDevelopmentMockMode()
      const handoffs: PatientPickupHandoff[] = []
      for (const req of state.emergencyRequests) {
        const hopping = state.emergencyHoppingMeta[req.id]
        if (!hopping || !hopping.accepted_store_id) continue
        if (patientId && hopping.patient_id !== patientId) continue
        const handoff = buildPatientPickupHandoff(req, hopping)
        if (handoff) handoffs.push(handoff)
      }
      return handoffs
    },

    async listPreviewPickupNotifications(
      patientId?: string
    ): Promise<PreviewPickupNotification[]> {
      assertDevelopmentMockMode()
      return state.previewPickupNotifications
        .filter((n) => (!patientId ? true : n.patient_id === patientId))
        .map((n) => ({ ...n }))
    },
  }
}

// ─── Per-Actor Isolated Dev Preview Store Registry ────────────────────────────
// Scoped strictly by authenticated actorId so different users never share
// mutable mock state. Stores plain MockPharmacyState data (NOT repository
// method closures) on globalThis so Next.js Turbopack dev route bundles AND
// HMR reloads always execute the latest repository logic against the same
// per-actor state within the active dev server process.
// Disabled and fails closed in production.

const MAX_DEV_ACTOR_STORES = 20

const globalForPharmacyMock = globalThis as typeof globalThis & {
  __medAssistPharmacyActorStateStore?: Map<string, MockActorStateEntry>
}

function getActorStateStore(): Map<string, MockActorStateEntry> {
  assertDevelopmentMockMode()
  if (!globalForPharmacyMock.__medAssistPharmacyActorStateStore) {
    globalForPharmacyMock.__medAssistPharmacyActorStateStore = new Map<
      string,
      MockActorStateEntry
    >()
  }
  return globalForPharmacyMock.__medAssistPharmacyActorStateStore
}

export function getIsolatedMockPharmacyRepository(
  actorId: string
): PharmacyRepository {
  const actorStateStore = getActorStateStore()

  const normalizedActorId = actorId.trim()
  if (!normalizedActorId) {
    throw new PharmacyRepositoryError(
      'VALIDATION_ERROR',
      'An authenticated actor ID is required for isolated pharmacy preview state.'
    )
  }

  let entry = actorStateStore.get(normalizedActorId)
  if (!entry) {
    if (actorStateStore.size >= MAX_DEV_ACTOR_STORES) {
      const oldestKey = actorStateStore.keys().next().value
      if (oldestKey) {
        actorStateStore.delete(oldestKey)
      }
    }

    entry = {
      state: createInitialMockPharmacyState(getTodayISTDate()),
      inFlightPrescriptionIds: new Set<string>(),
      inFlightProcurementRequestIds: new Set<string>(),
      inFlightPickupRequestIds: new Set<string>(),
    }
    actorStateStore.set(normalizedActorId, entry)
  }

  // Always wrap the shared per-actor data with fresh repository methods
  return createMockPharmacyRepository({ sharedEntry: entry })
}

export function resetIsolatedMockPharmacyRepository(actorId: string): void {
  const actorStateStore = getActorStateStore()
  const normalizedActorId = actorId.trim()
  if (normalizedActorId) {
    actorStateStore.delete(normalizedActorId)
  }
}
