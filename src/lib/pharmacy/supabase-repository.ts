import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'

import { createClient } from '@/lib/supabase/server'
import type {
  Database,
  InventoryBatch,
  Medicine,
  PrescriptionItemDetail,
  PrescriptionSummary,
  StockTransactionType,
  Supplier,
} from '@/types/database'
import type {
  ActiveIngredientSpec,
  AlternativeMedicineSuggestion,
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
  PreviewFormulationMetadata,
  PreviewPackingStatus,
  PreviewPrescriberApprovalRecord,
  PreviewPrescriptionNotification,
  PreviewSubstitutionAuditRecord,
} from './dispensing-types'
import {
  areFormulationsVerifiedEquivalent,
  computeFefoAllocation,
} from './dispensing-engine'
import type {
  CreateEmergencyRequestInput,
  CreateSupplierInput,
  CreateSupplierListingInput,
  EmergencyPriority,
  EmergencyQueueFilters,
  EmergencyQueueSummary,
  EmergencyRequestDetail,
  EmergencyRequestQueueItem,
  ReceiveEmergencyProcurementInput,
  ReceiveEmergencyProcurementResult,
  SupplierAvailabilityStatus,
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
  CreateNearbyPickupRequestInput,
  EmergencyFulfillmentMode,
  EmergencyItemCategory,
  ExpandEmergencyRadiusInput,
  PartnerMedicalStore,
  PartnerStoreAttempt,
  PartnerStoreRespondInput,
  PartnerStoreSimulatorOverview,
  PartnerStoreUpdatePackingInput,
  PatientPickupHandoff,
  PickupCollectorType,
  PreviewEmfOperationalStatus,
} from './emf-hopping-types'
import {
  FICTIONAL_HOSPITAL_LOCATION,
  PREVIEW_EQUIPMENT_CATALOG,
} from './emf-hopping-data'
import type { PharmacyRepository } from './repository'
import {
  PharmacyRepositoryError,
  type AdjustStockInput,
  type BatchListFilters,
  type CreateMedicineInput,
  type InventoryBatchWithDetails,
  type MedicineListFilters,
  type MedicineWithStockSummary,
  type PharmacyActorContext,
  type PharmacyInventorySummary,
  type PharmacySupplierOption,
  type ReceiveStockInput,
  type StockMutationResult,
  type StockTransactionFilters,
  type StockTransactionWithDetails,
  type ToggleMedicineStatusInput,
  type UpdateMedicineInput,
} from './types'
import {
  computeMedicineStockSummary,
  diffDaysFromISTDate,
  getBatchExpiryStatus,
  getTodayISTDate,
  isBatchUsable,
  PREVIEW_LOW_STOCK_THRESHOLD,
} from './utils'

// ─── Migration 030 RPC Response Row Types (Local Contract) ────────────────────

type MedicineRow = Medicine & {
  reorder_level?: number
}

type ReceiveBatchRpcRow = {
  batch_id: string
  transaction_id: string
  medicine_id: string
  batch_number: string
  quantity: number
  expiry_date: string
}

type AdjustBatchRpcRow = {
  batch_id: string
  transaction_id: string
  previous_quantity: number
  new_quantity: number
  signed_quantity: number
}

type InventorySummaryRpcRow = {
  total_medicines: number
  active_medicines: number
  inactive_medicines: number
  total_batches: number
  total_usable_units: number
  total_expired_units: number
  low_stock_medicines_count: number
  out_of_stock_medicines_count: number
  expiring_soon_batches_count: number
  expired_batches_count: number
}

type StockTransactionRpcRow = {
  id: string
  medicine_id: string
  medicine_name: string
  medicine_unit: string
  batch_id: string | null
  batch_number: string | null
  transaction_type: StockTransactionType
  quantity: number
  reference_id: string | null
  reference_type: string | null
  performed_by: string
  performed_by_name: string
  notes: string | null
  transacted_at: string
  created_at: string
}

type SupplierMedicineRpcRow = {
  id: string
  supplier_id: string
  supplier_name: string
  supplier_is_active: boolean
  medicine_id: string
  medicine_name: string
  medicine_brand: string | null
  medicine_strength: string | null
  medicine_form: string
  medicine_unit: string
  medicine_is_active: boolean
  unit_price: number | string
  lead_time_days: number | null
  is_preferred: boolean
  is_active: boolean
  reported_available_quantity: number
  availability_status: SupplierAvailabilityStatus
  last_availability_confirmed_at: string | null
  created_at: string
  updated_at: string
}

type DispensingMetadataRpcPayload = {
  packing_states: Array<{
    prescription_id: string
    packing_status: PreviewPackingStatus
    packed_by_id: string | null
    packed_by_name: string | null
    packing_started_at: string | null
    packing_completed_at: string | null
    attendant_name: string | null
  }>
  approvals: Array<{
    approval_reference: string
    prescriber_name: string
    approved_for_prescription_id: string
    approved_for_item_id: string
    original_medicine_id: string
    approved_alternative_medicine_id: string
    status: string
    authorized_at: string
    notes: string
  }>
  allocations: Array<{
    id: string
    prescription_id: string
    prescription_item_id: string
    original_medicine_id: string
    original_medicine_name: string
    actual_dispensed_medicine_id: string
    actual_dispensed_medicine_name: string
    batch_id: string
    batch_number: string
    quantity: number
    unit_selling_price: number | string
    line_total: number | string
    is_substituted: boolean
    approval_reference: string | null
    substitution_reason: string | null
    dispensed_by: string
    dispensed_by_name: string
    dispensed_at: string
  }>
  formulations: Array<{
    medicine_id: string
    active_ingredients: ActiveIngredientSpec[]
    strength: string
    dosage_form: string
    administration_route: string
    release_mechanism: string
    dispensing_unit: string
    is_verified: boolean
  }>
}

type PharmacistNotificationRpcRow = {
  id: string
  prescription_id: string
  dedupe_key: string
  title: string
  body: string
  type: 'INFO' | 'WARNING' | 'ALERT' | 'SUCCESS'
  is_read: boolean
  created_at: string
}

type DispenseFefoRpcPayload = {
  prescription_id: string
  dispensed_at: string
  dispensed_by: string
  dispensed_by_name: string
  transaction_ids: string[]
  billing_handoff: DispensingBillingHandoff
}

type LiveEmfRequestRow = {
  id: string
  requested_by: string
  requested_by_name: string
  medicine_id: string | null
  item_key: string | null
  item_name: string
  item_unit: string
  item_category: EmergencyItemCategory
  fulfillment_mode: EmergencyFulfillmentMode
  quantity_needed: number
  quantity_fulfilled: number
  priority: EmergencyPriority
  status: 'PENDING' | 'ACCEPTED' | 'PARTIALLY_FULFILLED' | 'FULFILLED' | 'REJECTED' | 'CANCELLED'
  operational_status: PreviewEmfOperationalStatus | null
  reason: string
  search_radius_km: number | string
  expanded_radius_used: boolean
  response_timeout_seconds: number
  linked_prescription_id: string | null
  linked_prescription_item_id: string | null
  patient_id: string | null
  patient_name: string | null
  attendant_name: string | null
  accepted_store_id: string | null
  accepted_store_name: string | null
  accepted_store_address: string | null
  accepted_store_phone: string | null
  stock_reserved: boolean
  prescription_verified_for_pickup: boolean
  prescription_verified_at: string | null
  collection_reference: string | null
  collected_at: string | null
  collected_by_type: 'PATIENT' | 'AUTHORIZED_ATTENDANT' | null
  collected_by_name: string | null
  procurement_reference: string | null
  created_at: string
  updated_at: string
  offers: PartnerStoreAttempt[]
}

function mapEmfRowToDetail(row: LiveEmfRequestRow): EmergencyRequestDetail {
  const offers = row.offers ?? []
  const activeOffer = offers.find((o) => o.result === 'PENDING_RESPONSE') ?? null
  const acceptedOffer = offers.find((o) => o.result === 'ACCEPTED') ?? null
  const remainingSec = activeOffer
    ? Math.max(0, Math.floor((new Date(activeOffer.expires_at).getTime() - Date.now()) / 1000))
    : null

  const pickupHandoff: PatientPickupHandoff | null =
    row.fulfillment_mode === 'NEARBY_STORE_PICKUP' && row.accepted_store_id && row.accepted_store_name
      ? {
          patient_id: row.patient_id,
          patient_name: row.patient_name,
          emergency_request_id: row.id,
          request_reference: `EMF-${row.id.slice(0, 8).toUpperCase()}`,
          item_name: row.item_name,
          item_category: row.item_category,
          quantity: row.quantity_needed,
          unit: row.item_unit,
          requires_prescription: row.item_category === 'MEDICINE',
          prescription_verified: row.prescription_verified_for_pickup,
          accepted_store_id: row.accepted_store_id,
          accepted_store_name: row.accepted_store_name,
          store_address: row.accepted_store_address ?? '',
          estimated_distance_km: Number(acceptedOffer?.distance_km ?? 0),
          store_phone: row.accepted_store_phone ?? '',
          packing_status:
            row.operational_status === 'COLLECTED'
              ? 'COLLECTED'
              : row.operational_status === 'READY_FOR_PICKUP'
                ? 'READY_FOR_PICKUP'
                : row.operational_status === 'PACKING'
                  ? 'PACKING'
                  : 'NOT_STARTED',
          pickup_status: row.operational_status ?? 'ACCEPTED',
          collection_reference: row.collection_reference ?? `PKP-${row.id.slice(0, 8).toUpperCase()}`,
          attendant_name: row.attendant_name,
          collected_by_type: row.collected_by_type,
          collected_by_name: row.collected_by_name,
          ready_notification: null,
        }
      : null

  return {
    id: row.id,
    requested_by: row.requested_by,
    medicine_id: row.medicine_id ?? '',
    quantity_needed: row.quantity_needed,
    quantity_fulfilled: row.quantity_fulfilled,
    priority: row.priority,
    status: row.status,
    reason: row.reason,
    needed_by: null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    medicine_name: row.item_name,
    medicine_strength: null,
    medicine_form: row.item_category,
    medicine_unit: row.item_unit,
    requested_by_name: row.requested_by_name,
    remaining_quantity: Math.max(0, row.quantity_needed - row.quantity_fulfilled),
    fulfillment_mode: row.fulfillment_mode,
    item_category: row.item_category,
    operational_status: row.operational_status,
    active_partner_store_name:
      row.accepted_store_name ?? activeOffer?.store_name ?? null,
    active_partner_store_distance_km:
      acceptedOffer
        ? Number(acceptedOffer.distance_km)
        : activeOffer
          ? Number(activeOffer.distance_km)
          : null,
    attempts_count: offers.length,
    linked_prescription_id: row.linked_prescription_id,
    linked_prescription_item_id: row.linked_prescription_item_id,
    selected_supplier_id: null,
    selected_supplier_name: null,
    matching_supplier_count: 0,
    procurement_reference: row.procurement_reference,
    matching_suppliers: [],
    events: [],
    hopping:
      row.fulfillment_mode === 'NEARBY_STORE_PICKUP'
        ? {
            fulfillment_mode: row.fulfillment_mode,
            item_category: row.item_category,
            item_key: row.item_key ?? '',
            item_name: row.item_name,
            item_unit: row.item_unit,
            requires_prescription: row.item_category === 'MEDICINE',
            operational_status: row.operational_status ?? 'SEARCHING',
            search_radius_km: Number(row.search_radius_km),
            expanded_radius_used: row.expanded_radius_used,
            response_timeout_seconds: row.response_timeout_seconds,
            current_store_id: activeOffer?.store_id ?? null,
            current_store_name: activeOffer?.store_name ?? null,
            current_store_distance_km: activeOffer ? Number(activeOffer.distance_km) : null,
            current_offer_expires_at: activeOffer?.expires_at ?? null,
            remaining_response_seconds: remainingSec,
            accepted_store_id: row.accepted_store_id,
            accepted_store_name: row.accepted_store_name,
            accepted_store_address: row.accepted_store_address,
            accepted_store_phone: row.accepted_store_phone,
            accepted_store_distance_km: acceptedOffer ? Number(acceptedOffer.distance_km) : null,
            stock_reserved: row.stock_reserved,
            prescription_verified_for_pickup: row.prescription_verified_for_pickup,
            prescription_verified_at: row.prescription_verified_at,
            collected_at: row.collected_at,
            collected_by_type: row.collected_by_type,
            collected_by_name: row.collected_by_name,
            patient_name: row.patient_name,
            attendant_name: row.attendant_name,
            patient_id: row.patient_id,
            attempts: offers.map((o) => ({ ...o, distance_km: Number(o.distance_km) })),
            pickup_handoff: pickupHandoff,
          }
        : null,
  }
}

type PostgrestErrorLike = {
  code?: string
  message: string
  details?: string | null
  hint?: string | null
}

type DynamicRpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: PostgrestErrorLike | null }>
}

// ─── Error Mapping (Fail Closed — Never Fall Back to Mock) ────────────────────

function throwMappedRpcError(
  error: PostgrestErrorLike,
  fallbackMessage: string
): never {
  const code = error.code ?? ''
  const msg = error.message || fallbackMessage

  if (code === '23505') {
    throw new PharmacyRepositoryError('CONFLICT', msg)
  }
  if (code === 'P0002') {
    throw new PharmacyRepositoryError('NOT_FOUND', msg)
  }
  if (code === '42501') {
    throw new PharmacyRepositoryError('VALIDATION_ERROR', msg)
  }
  if (code === '22023') {
    if (/insufficient stock/i.test(msg)) {
      throw new PharmacyRepositoryError('INSUFFICIENT_STOCK', msg)
    }
    if (/expired/i.test(msg)) {
      throw new PharmacyRepositoryError('EXPIRED_BATCH', msg)
    }
    if (/inactive medicine/i.test(msg)) {
      throw new PharmacyRepositoryError('INACTIVE_MEDICINE', msg)
    }
    throw new PharmacyRepositoryError('VALIDATION_ERROR', msg)
  }

  throw new PharmacyRepositoryError('VALIDATION_ERROR', msg || fallbackMessage)
}

function buildIdempotencyKey(prefix: string, provided?: string): string {
  const trimmed = provided?.trim()
  if (trimmed && /^[A-Za-z0-9._:-]{8,128}$/.test(trimmed)) {
    return trimmed
  }
  return `${prefix}_${randomUUID()}`
}

function mapSupplierListingRow(
  row: SupplierMedicineRpcRow
): SupplierMedicineListing {
  return {
    id: row.id,
    supplier_id: row.supplier_id,
    supplier_name: row.supplier_name,
    supplier_is_active: row.supplier_is_active,
    medicine_id: row.medicine_id,
    medicine_name: row.medicine_name,
    medicine_brand: row.medicine_brand,
    medicine_strength: row.medicine_strength,
    medicine_form: row.medicine_form,
    medicine_unit: row.medicine_unit,
    medicine_is_active: row.medicine_is_active,
    unit_price: Number(row.unit_price),
    lead_time_days: row.lead_time_days,
    is_preferred: row.is_preferred,
    is_active: row.is_active,
    reported_available_quantity: Number(row.reported_available_quantity),
    availability_status: row.availability_status,
    last_availability_confirmed_at: row.last_availability_confirmed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function buildEnrichedBatch(
  batch: InventoryBatch,
  med: Medicine,
  sup: Supplier | null,
  todayIST: string
): InventoryBatchWithDetails {
  const expiryStatus = getBatchExpiryStatus(batch.expiry_date, todayIST)
  const daysUntilExpiry = diffDaysFromISTDate(batch.expiry_date, todayIST)
  return {
    ...batch,
    unit_cost: Number(batch.unit_cost),
    selling_price: Number(batch.selling_price),
    medicine_name: med.name,
    medicine_generic_name: med.generic_name,
    medicine_form: med.form,
    medicine_strength: med.strength,
    medicine_unit: med.unit,
    medicine_is_active: med.is_active,
    supplier_name: sup?.name ?? null,
    expiry_status: expiryStatus,
    days_until_expiry: daysUntilExpiry,
    is_usable: isBatchUsable(batch, todayIST),
  }
}

function notImplementedForPhase(feature: string): never {
  throw new PharmacyRepositoryError(
    'NOT_IMPLEMENTED',
    `${feature} is not yet available in live mode.`
  )
}

// ─── Authenticated Live Supabase Pharmacy Repository ──────────────────────────

export function createSupabasePharmacyRepository(
  injectedClient?: SupabaseClient<Database>
): PharmacyRepository {
  async function getSupabase(): Promise<SupabaseClient<Database>> {
    if (injectedClient) return injectedClient
    return createClient()
  }

  async function callRpc<T>(
    fn: string,
    args?: Record<string, unknown>,
    fallbackMessage = `Pharmacy RPC ${fn} failed.`
  ): Promise<T> {
    const supabase = await getSupabase()
    const rpcClient = supabase as unknown as DynamicRpcClient
    const { data, error } = await rpcClient.rpc(fn, args)
    if (error) {
      throwMappedRpcError(error, fallbackMessage)
    }
    return data as T
  }

  async function fetchMedicinesAndBatches(): Promise<{
    medicines: MedicineRow[]
    batches: InventoryBatch[]
  }> {
    const supabase = await getSupabase()
    const [medRes, batchRes] = await Promise.all([
      supabase.from('medicines').select('*').order('name', { ascending: true }),
      supabase
        .from('inventory_batches')
        .select('*')
        .order('expiry_date', { ascending: true }),
    ])

    if (medRes.error) {
      throwMappedRpcError(medRes.error, 'Failed to load medicines catalog.')
    }
    if (batchRes.error) {
      throwMappedRpcError(batchRes.error, 'Failed to load inventory batches.')
    }

    return {
      medicines: (medRes.data ?? []) as MedicineRow[],
      batches: (batchRes.data ?? []) as InventoryBatch[],
    }
  }

  async function getSupplierListingById(
    listingId: string
  ): Promise<SupplierMedicineListing | null> {
    const rows = await callRpc<SupplierMedicineRpcRow[]>(
      'get_pharmacy_supplier_medicines',
      { p_supplier_id: null, p_medicine_id: null, p_active_only: false },
      'Failed to load supplier medicine listings.'
    )
    const match = (rows ?? []).find((r) => r.id === listingId)
    return match ? mapSupplierListingRow(match) : null
  }

  const repo: PharmacyRepository = {
    mode: 'supabase',

    async listMedicines(
      filters?: MedicineListFilters
    ): Promise<MedicineWithStockSummary[]> {
      const { medicines, batches } = await fetchMedicinesAndBatches()
      const todayIST = getTodayISTDate()

      const batchesByMedicine = new Map<string, InventoryBatch[]>()
      for (const batch of batches) {
        const list = batchesByMedicine.get(batch.medicine_id)
        if (list) list.push(batch)
        else batchesByMedicine.set(batch.medicine_id, [batch])
      }

      let summaries = medicines.map((med) =>
        computeMedicineStockSummary(
          med,
          batchesByMedicine.get(med.id) ?? [],
          todayIST
        )
      )

      if (filters?.search) {
        const q = filters.search.trim().toLowerCase()
        summaries = summaries.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (m.generic_name?.toLowerCase().includes(q) ?? false) ||
            (m.brand?.toLowerCase().includes(q) ?? false)
        )
      }

      if (filters?.category) {
        const cat = filters.category.trim().toUpperCase()
        summaries = summaries.filter((m) => m.category.toUpperCase() === cat)
      }

      if (filters?.form) {
        const form = filters.form.trim().toUpperCase()
        summaries = summaries.filter((m) => m.form.toUpperCase() === form)
      }

      if (typeof filters?.isActive === 'boolean') {
        summaries = summaries.filter((m) => m.is_active === filters.isActive)
      }

      if (filters?.stockStatus && filters.stockStatus !== 'all') {
        summaries = summaries.filter(
          (m) => m.stock_status === filters.stockStatus
        )
      }

      return summaries
    },

    async getMedicineById(
      medicineId: string
    ): Promise<MedicineWithStockSummary | null> {
      const supabase = await getSupabase()
      const [medRes, batchRes] = await Promise.all([
        supabase.from('medicines').select('*').eq('id', medicineId).maybeSingle(),
        supabase
          .from('inventory_batches')
          .select('*')
          .eq('medicine_id', medicineId),
      ])

      if (medRes.error) {
        throwMappedRpcError(medRes.error, 'Failed to load medicine details.')
      }
      if (!medRes.data) return null
      if (batchRes.error) {
        throwMappedRpcError(batchRes.error, 'Failed to load medicine batches.')
      }

      const med = medRes.data as MedicineRow
      return computeMedicineStockSummary(
        med,
        (batchRes.data ?? []) as InventoryBatch[],
        getTodayISTDate()
      )
    },

    async createMedicine(
      input: CreateMedicineInput,
      _actor: PharmacyActorContext
    ): Promise<MedicineWithStockSummary> {
      void _actor
      const created = await callRpc<MedicineRow>(
        'upsert_medicine',
        {
          p_name: input.name,
          p_category: input.category,
          p_form: input.form,
          p_id: null,
          p_generic_name: input.generic_name ?? null,
          p_brand: input.brand ?? null,
          p_strength: input.strength ?? null,
          p_unit: input.unit ?? 'units',
          p_requires_prescription: input.requires_prescription ?? true,
          p_reorder_level: PREVIEW_LOW_STOCK_THRESHOLD,
          p_is_active: true,
        },
        'Failed to create medicine.'
      )

      return computeMedicineStockSummary(created, [], getTodayISTDate())
    },

    async updateMedicine(
      input: UpdateMedicineInput,
      _actor: PharmacyActorContext
    ): Promise<MedicineWithStockSummary> {
      void _actor
      const existing = await repo.getMedicineById(input.id)
      const existingMed = existing as (MedicineWithStockSummary & { reorder_level?: number }) | null

      const updated = await callRpc<MedicineRow>(
        'upsert_medicine',
        {
          p_name: input.name,
          p_category: input.category,
          p_form: input.form,
          p_id: input.id,
          p_generic_name: input.generic_name ?? null,
          p_brand: input.brand ?? null,
          p_strength: input.strength ?? null,
          p_unit: input.unit ?? existing?.unit ?? 'units',
          p_requires_prescription:
            input.requires_prescription ?? existing?.requires_prescription ?? true,
          p_reorder_level:
            typeof existingMed?.reorder_level === 'number'
              ? existingMed.reorder_level
              : PREVIEW_LOW_STOCK_THRESHOLD,
          p_is_active: input.is_active ?? existing?.is_active ?? true,
        },
        'Failed to update medicine.'
      )

      const refreshed = await repo.getMedicineById(updated.id)
      if (!refreshed) {
        return computeMedicineStockSummary(updated, [], getTodayISTDate())
      }
      return refreshed
    },

    async setMedicineActiveStatus(
      input: ToggleMedicineStatusInput,
      _actor: PharmacyActorContext
    ): Promise<MedicineWithStockSummary> {
      void _actor
      const updated = await callRpc<MedicineRow>(
        'set_medicine_active',
        {
          p_medicine_id: input.id,
          p_is_active: input.is_active,
        },
        'Failed to update medicine status.'
      )

      const refreshed = await repo.getMedicineById(updated.id)
      if (!refreshed) {
        return computeMedicineStockSummary(updated, [], getTodayISTDate())
      }
      return refreshed
    },

    async listBatches(
      filters?: BatchListFilters
    ): Promise<InventoryBatchWithDetails[]> {
      const [{ medicines, batches }, suppliers] = await Promise.all([
        fetchMedicinesAndBatches(),
        callRpc<Supplier[]>(
          'get_pharmacy_suppliers',
          { p_active_only: false },
          'Failed to load suppliers.'
        ),
      ])

      const medMap = new Map(medicines.map((m) => [m.id, m]))
      const supMap = new Map((suppliers ?? []).map((s) => [s.id, s]))
      const todayIST = getTodayISTDate()

      let enriched = batches
        .map((b) => {
          const med = medMap.get(b.medicine_id)
          if (!med) return null
          const sup = b.supplier_id ? supMap.get(b.supplier_id) ?? null : null
          return buildEnrichedBatch(b, med, sup, todayIST)
        })
        .filter((b): b is InventoryBatchWithDetails => b !== null)

      if (filters?.medicineId) {
        enriched = enriched.filter((b) => b.medicine_id === filters.medicineId)
      }
      if (filters?.supplierId) {
        enriched = enriched.filter((b) => b.supplier_id === filters.supplierId)
      }
      if (filters?.expiryStatus && filters.expiryStatus !== 'all') {
        enriched = enriched.filter(
          (b) => b.expiry_status === filters.expiryStatus
        )
      }
      if (filters?.stockAvailability === 'in_stock') {
        enriched = enriched.filter((b) => b.quantity > 0)
      } else if (filters?.stockAvailability === 'empty') {
        enriched = enriched.filter((b) => b.quantity === 0)
      } else if (filters?.includeEmpty === false) {
        enriched = enriched.filter((b) => b.quantity > 0)
      }
      if (filters?.search) {
        const q = filters.search.trim().toLowerCase()
        enriched = enriched.filter(
          (b) =>
            b.medicine_name.toLowerCase().includes(q) ||
            b.batch_number.toLowerCase().includes(q) ||
            (b.supplier_name?.toLowerCase().includes(q) ?? false)
        )
      }

      return enriched
    },

    async getBatchById(
      batchId: string
    ): Promise<InventoryBatchWithDetails | null> {
      const all = await repo.listBatches()
      return all.find((b) => b.id === batchId) ?? null
    },

    async receiveStock(
      input: ReceiveStockInput,
      _actor: PharmacyActorContext
    ): Promise<StockMutationResult> {
      void _actor
      const idempotencyKey = buildIdempotencyKey('recv', input.idempotency_key)

      const rows = await callRpc<ReceiveBatchRpcRow[]>(
        'receive_inventory_batch',
        {
          p_medicine_id: input.medicine_id,
          p_batch_number: input.batch_number,
          p_quantity: input.quantity,
          p_unit_cost: input.unit_cost,
          p_selling_price: input.selling_price,
          p_expiry_date: input.expiry_date,
          p_manufacture_date: input.manufacture_date ?? null,
          p_supplier_id: input.supplier_id ?? null,
          p_notes: input.notes ?? null,
          p_idempotency_key: idempotencyKey,
        },
        'Failed to receive stock batch.'
      )

      const resultRow = Array.isArray(rows) ? rows[0] : (rows as ReceiveBatchRpcRow)
      if (!resultRow) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          'Stock receipt did not return a batch record.'
        )
      }

      const [batch, txns] = await Promise.all([
        repo.getBatchById(resultRow.batch_id),
        repo.listStockTransactions({ batchId: resultRow.batch_id, limit: 10 }),
      ])

      const txn = txns.find((t) => t.id === resultRow.transaction_id) ?? txns[0]
      if (!batch || !txn) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Stock receipt committed, but refreshed batch/ledger record could not be loaded.'
        )
      }

      return { batch, transaction: txn }
    },

    async adjustStock(
      input: AdjustStockInput,
      _actor: PharmacyActorContext
    ): Promise<StockMutationResult> {
      void _actor
      const idempotencyKey = buildIdempotencyKey('adj', input.idempotency_key)

      const rows = await callRpc<AdjustBatchRpcRow[]>(
        'adjust_inventory_batch',
        {
          p_medicine_id: input.medicine_id,
          p_batch_id: input.batch_id,
          p_transaction_type: input.transaction_type,
          p_quantity: input.quantity,
          p_notes: input.notes,
          p_reference_id: input.reference_id ?? null,
          p_reference_type: input.reference_type ?? null,
          p_idempotency_key: idempotencyKey,
        },
        'Failed to adjust inventory batch.'
      )

      const resultRow = Array.isArray(rows) ? rows[0] : (rows as AdjustBatchRpcRow)
      if (!resultRow) {
        throw new PharmacyRepositoryError(
          'VALIDATION_ERROR',
          'Stock adjustment did not return a transaction record.'
        )
      }

      const [batch, txns] = await Promise.all([
        repo.getBatchById(resultRow.batch_id),
        repo.listStockTransactions({ batchId: resultRow.batch_id, limit: 10 }),
      ])

      const txn = txns.find((t) => t.id === resultRow.transaction_id) ?? txns[0]
      if (!batch || !txn) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Stock adjustment committed, but refreshed batch/ledger record could not be loaded.'
        )
      }

      return { batch, transaction: txn }
    },

    async listStockTransactions(
      filters?: StockTransactionFilters
    ): Promise<StockTransactionWithDetails[]> {
      const rows = await callRpc<StockTransactionRpcRow[]>(
        'get_pharmacy_stock_transactions',
        {
          p_medicine_id: filters?.medicineId ?? null,
          p_batch_id: filters?.batchId ?? null,
          p_transaction_type:
            filters?.transactionType && filters.transactionType !== 'all'
              ? filters.transactionType
              : null,
          p_date_ist: filters?.date ?? null,
          p_limit: filters?.limit ?? 100,
        },
        'Failed to load stock transactions.'
      )

      let items: StockTransactionWithDetails[] = (rows ?? []).map((r) => ({
        id: r.id,
        medicine_id: r.medicine_id,
        batch_id: r.batch_id,
        transaction_type: r.transaction_type,
        quantity: r.quantity,
        reference_id: r.reference_id,
        reference_type: r.reference_type,
        performed_by: r.performed_by,
        notes: r.notes,
        transacted_at: r.transacted_at,
        created_at: r.created_at,
        medicine_name: r.medicine_name,
        medicine_unit: r.medicine_unit,
        batch_number: r.batch_number,
        performed_by_name: r.performed_by_name,
      }))

      if (filters?.search) {
        const q = filters.search.trim().toLowerCase()
        items = items.filter(
          (t) =>
            t.medicine_name.toLowerCase().includes(q) ||
            (t.batch_number?.toLowerCase().includes(q) ?? false) ||
            (t.notes?.toLowerCase().includes(q) ?? false) ||
            t.performed_by_name.toLowerCase().includes(q)
        )
      }

      return items
    },

    async getInventorySummary(): Promise<PharmacyInventorySummary> {
      const rows = await callRpc<InventorySummaryRpcRow[]>(
        'get_pharmacy_inventory_summary',
        undefined,
        'Failed to load pharmacy inventory summary.'
      )
      const row = Array.isArray(rows) ? rows[0] : (rows as InventorySummaryRpcRow)
      return {
        total_medicines: Number(row?.total_medicines ?? 0),
        active_medicines: Number(row?.active_medicines ?? 0),
        inactive_medicines: Number(row?.inactive_medicines ?? 0),
        total_batches: Number(row?.total_batches ?? 0),
        total_usable_units: Number(row?.total_usable_units ?? 0),
        total_expired_units: Number(row?.total_expired_units ?? 0),
        low_stock_medicines_count: Number(row?.low_stock_medicines_count ?? 0),
        out_of_stock_medicines_count: Number(
          row?.out_of_stock_medicines_count ?? 0
        ),
        expiring_soon_batches_count: Number(
          row?.expiring_soon_batches_count ?? 0
        ),
        expired_batches_count: Number(row?.expired_batches_count ?? 0),
        low_stock_threshold: PREVIEW_LOW_STOCK_THRESHOLD,
      }
    },

    async listActiveSuppliers(): Promise<PharmacySupplierOption[]> {
      const suppliers = await callRpc<Supplier[]>(
        'get_pharmacy_suppliers',
        { p_active_only: true },
        'Failed to load active suppliers.'
      )
      return (suppliers ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        is_active: s.is_active,
      }))
    },

    async listSuppliers(
      filters?: SupplierListFilters
    ): Promise<SupplierWithCatalog[]> {
      const [suppliers, listingRows] = await Promise.all([
        callRpc<Supplier[]>(
          'get_pharmacy_suppliers',
          { p_active_only: false },
          'Failed to load suppliers.'
        ),
        callRpc<SupplierMedicineRpcRow[]>(
          'get_pharmacy_supplier_medicines',
          { p_supplier_id: null, p_medicine_id: null, p_active_only: false },
          'Failed to load supplier medicine catalog.'
        ),
      ])

      const listingsBySupplier = new Map<string, SupplierMedicineListing[]>()
      for (const row of listingRows ?? []) {
        const mapped = mapSupplierListingRow(row)
        const list = listingsBySupplier.get(mapped.supplier_id)
        if (list) list.push(mapped)
        else listingsBySupplier.set(mapped.supplier_id, [mapped])
      }

      let result: SupplierWithCatalog[] = (suppliers ?? []).map((s) => {
        const listings = listingsBySupplier.get(s.id) ?? []
        return {
          ...s,
          total_listing_count: listings.length,
          active_listing_count: listings.filter((l) => l.is_active).length,
          listings,
        }
      })

      if (typeof filters?.isActive === 'boolean') {
        result = result.filter((s) => s.is_active === filters.isActive)
      }

      if (filters?.search) {
        const q = filters.search.trim().toLowerCase()
        result = result.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.contact_person?.toLowerCase().includes(q) ?? false) ||
            s.phone.toLowerCase().includes(q) ||
            (s.license_number?.toLowerCase().includes(q) ?? false)
        )
      }

      return result
    },

    async getSupplierSummary(): Promise<SupplierSummary> {
      const suppliers = await repo.listSuppliers()
      const activeSuppliers = suppliers.filter((s) => s.is_active)
      const totalActiveListings = suppliers.reduce(
        (acc, s) =>
          acc +
          (s.is_active
            ? s.listings.filter((l) => l.is_active && l.medicine_is_active).length
            : 0),
        0
      )
      return {
        total_suppliers: suppliers.length,
        active_suppliers: activeSuppliers.length,
        inactive_suppliers: suppliers.length - activeSuppliers.length,
        total_active_listings: totalActiveListings,
      }
    },

    async createSupplier(
      input: CreateSupplierInput,
      _actor: PharmacyActorContext
    ): Promise<SupplierWithCatalog> {
      void _actor
      const created = await callRpc<Supplier>(
        'upsert_supplier',
        {
          p_name: input.name,
          p_phone: input.phone,
          p_id: null,
          p_contact_person: input.contact_person ?? null,
          p_email: input.email ?? null,
          p_address: input.address ?? null,
          p_license_number: input.license_number ?? null,
          p_is_active: true,
        },
        'Failed to create supplier.'
      )

      return {
        ...created,
        total_listing_count: 0,
        active_listing_count: 0,
        listings: [],
      }
    },

    async updateSupplier(
      input: UpdateSupplierInput,
      _actor: PharmacyActorContext
    ): Promise<SupplierWithCatalog> {
      void _actor
      const updated = await callRpc<Supplier>(
        'upsert_supplier',
        {
          p_name: input.name,
          p_phone: input.phone,
          p_id: input.id,
          p_contact_person: input.contact_person ?? null,
          p_email: input.email ?? null,
          p_address: input.address ?? null,
          p_license_number: input.license_number ?? null,
          p_is_active: input.is_active ?? true,
        },
        'Failed to update supplier.'
      )

      const all = await repo.listSuppliers()
      return (
        all.find((s) => s.id === updated.id) ?? {
          ...updated,
          total_listing_count: 0,
          active_listing_count: 0,
          listings: [],
        }
      )
    },

    async setSupplierActiveStatus(
      input: ToggleSupplierStatusInput,
      _actor: PharmacyActorContext
    ): Promise<SupplierWithCatalog> {
      void _actor
      const updated = await callRpc<Supplier>(
        'set_supplier_active',
        {
          p_supplier_id: input.id,
          p_is_active: input.is_active,
        },
        'Failed to update supplier status.'
      )

      const all = await repo.listSuppliers()
      return (
        all.find((s) => s.id === updated.id) ?? {
          ...updated,
          total_listing_count: 0,
          active_listing_count: 0,
          listings: [],
        }
      )
    },

    async createSupplierListing(
      input: CreateSupplierListingInput,
      _actor: PharmacyActorContext
    ): Promise<SupplierMedicineListing> {
      void _actor
      const confirm = input.availability_status === 'CONFIRMED'
      const created = await callRpc<{ id: string }>(
        'upsert_supplier_medicine',
        {
          p_supplier_id: input.supplier_id,
          p_medicine_id: input.medicine_id,
          p_unit_price: input.unit_price,
          p_id: null,
          p_lead_time_days: input.lead_time_days ?? null,
          p_is_preferred: input.is_preferred ?? false,
          p_reported_available_quantity: input.reported_available_quantity,
          p_availability_status: input.availability_status ?? null,
          p_is_active: true,
          p_confirm_availability: confirm,
        },
        'Failed to create supplier medicine listing.'
      )

      const hydrated = await getSupplierListingById(created.id)
      if (!hydrated) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Created supplier listing could not be loaded.'
        )
      }
      return hydrated
    },

    async updateSupplierListing(
      input: UpdateSupplierListingInput,
      _actor: PharmacyActorContext
    ): Promise<SupplierMedicineListing> {
      void _actor
      const existing = await getSupplierListingById(input.id)
      if (!existing) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Supplier medicine listing not found.'
        )
      }

      const qtyChanged =
        input.reported_available_quantity !== existing.reported_available_quantity
      const wantsConfirm = input.availability_status === 'CONFIRMED'
      const shouldConfirmExplicitly =
        wantsConfirm &&
        (existing.availability_status !== 'CONFIRMED' || qtyChanged)

      // If caller is only confirming availability without changing price/lead/preferred,
      // call the dedicated confirmation RPC directly.
      const priceUnchanged = Number(input.unit_price) === Number(existing.unit_price)
      const leadUnchanged =
        (input.lead_time_days ?? existing.lead_time_days) === existing.lead_time_days
      const prefUnchanged =
        (input.is_preferred ?? existing.is_preferred) === existing.is_preferred

      if (shouldConfirmExplicitly && priceUnchanged && leadUnchanged && prefUnchanged) {
        await callRpc<{ id: string }>(
          'confirm_supplier_medicine_availability',
          {
            p_id: existing.id,
            p_supplier_id: existing.supplier_id,
            p_medicine_id: existing.medicine_id,
            p_reported_available_quantity: input.reported_available_quantity,
          },
          'Failed to confirm supplier medicine availability.'
        )
      } else {
        await callRpc<{ id: string }>(
          'upsert_supplier_medicine',
          {
            p_supplier_id: existing.supplier_id,
            p_medicine_id: existing.medicine_id,
            p_unit_price: input.unit_price,
            p_id: existing.id,
            p_lead_time_days: input.lead_time_days ?? null,
            p_is_preferred: input.is_preferred ?? null,
            p_reported_available_quantity: input.reported_available_quantity,
            p_availability_status: input.availability_status ?? null,
            p_is_active: null,
            p_confirm_availability: shouldConfirmExplicitly,
          },
          'Failed to update supplier medicine listing.'
        )
      }

      const hydrated = await getSupplierListingById(existing.id)
      if (!hydrated) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Updated supplier listing could not be loaded.'
        )
      }
      return hydrated
    },

    async setSupplierListingActiveStatus(
      input: ToggleSupplierListingStatusInput,
      _actor: PharmacyActorContext
    ): Promise<SupplierMedicineListing> {
      void _actor
      const existing = await getSupplierListingById(input.id)
      if (!existing) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Supplier medicine listing not found.'
        )
      }

      await callRpc<{ id: string }>(
        'upsert_supplier_medicine',
        {
          p_supplier_id: existing.supplier_id,
          p_medicine_id: existing.medicine_id,
          p_unit_price: existing.unit_price,
          p_id: existing.id,
          p_lead_time_days: null,
          p_is_preferred: null,
          p_reported_available_quantity: null,
          p_availability_status: null,
          p_is_active: input.is_active,
          p_confirm_availability: false,
        },
        'Failed to update supplier listing status.'
      )

      const hydrated = await getSupplierListingById(existing.id)
      if (!hydrated) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Updated supplier listing could not be loaded.'
        )
      }
      return hydrated
    },

    // ─── Phase 09B.3: Live Prescription Dispensing, Packing & Smart Alternatives ───

    async listDispensingPrescriptions(
      filters?: DispensingQueueFilters
    ): Promise<DispensingPrescriptionQueueItem[]> {
      const [rxRows, meta, { medicines, batches }] = await Promise.all([
        callRpc<PrescriptionSummary[]>(
          'get_prescriptions',
          {
            p_encounter_id: null,
            p_patient_id: null,
            p_status:
              filters?.status && filters.status !== 'all'
                ? filters.status
                : null,
          },
          'Failed to load prescriptions queue.'
        ),
        callRpc<DispensingMetadataRpcPayload>(
          'get_pharmacy_dispensing_metadata',
          { p_prescription_id: null },
          'Failed to load dispensing metadata.'
        ),
        fetchMedicinesAndBatches(),
      ])

      const todayIST = getTodayISTDate()
      const medMap = new Map(medicines.map((m) => [m.id, m]))
      const packingMap = new Map(
        (meta?.packing_states ?? []).map((p) => [p.prescription_id, p])
      )
      const formMap = new Map<string, PreviewFormulationMetadata>(
        (meta?.formulations ?? []).map((f) => [f.medicine_id, f])
      )
      const subRxSet = new Set(
        (meta?.allocations ?? [])
          .filter((a) => a.is_substituted)
          .map((a) => a.prescription_id)
      )

      let summaries = rxRows ?? []
      if (filters?.search) {
        const q = filters.search.trim().toLowerCase()
        summaries = summaries.filter(
          (rx) =>
            rx.patient_name.toLowerCase().includes(q) ||
            rx.patient_mrn.toLowerCase().includes(q) ||
            rx.prescription_id.toLowerCase().includes(q) ||
            rx.doctor_name.toLowerCase().includes(q)
        )
      }
      if (filters?.date) {
        summaries = summaries.filter((rx) => {
          const istDate = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(rx.created_at))
          return istDate === filters.date
        })
      }

      const itemsByRx = new Map<string, PrescriptionItemDetail[]>()
      const pendingSummaries = summaries.filter((r) => r.status === 'PENDING')
      await Promise.all(
        pendingSummaries.map(async (rx) => {
          const rxItems = await callRpc<PrescriptionItemDetail[]>(
            'get_prescription_items',
            { p_prescription_id: rx.prescription_id },
            'Failed to load prescription items.'
          )
          itemsByRx.set(rx.prescription_id, rxItems ?? [])
        })
      )

      return summaries.map((rx) => {
        const pack = packingMap.get(rx.prescription_id)
        const packingStatus: PreviewPackingStatus =
          rx.status === 'DISPENSED'
            ? 'DISPENSED'
            : (pack?.packing_status ?? 'NEW_PRESCRIPTION')

        let stockReadiness: DispensingStockReadiness =
          rx.status === 'DISPENSED'
            ? 'DISPENSED'
            : rx.status === 'CANCELLED'
              ? 'CANCELLED'
              : 'READY'
        let shortageCount = 0
        let altEligibleCount = 0

        if (rx.status === 'PENDING') {
          const rxItems = itemsByRx.get(rx.prescription_id) ?? []
          for (const item of rxItems) {
            const med = medMap.get(item.medicine_id)
            const plan = computeFefoAllocation(med, batches, item.quantity, todayIST)
            if (!plan.is_fulfilled) {
              shortageCount += 1
              const origForm = formMap.get(item.medicine_id)
              const hasAlt = medicines.some((cand) => {
                if (cand.id === item.medicine_id || !cand.is_active) return false
                if (!areFormulationsVerifiedEquivalent(origForm, formMap.get(cand.id))) {
                  return false
                }
                return computeFefoAllocation(cand, batches, item.quantity, todayIST).is_fulfilled
              })
              if (hasAlt) altEligibleCount += 1
            }
          }

          if (shortageCount > 0) {
            stockReadiness =
              altEligibleCount === shortageCount
                ? 'ALTERNATIVE_AVAILABLE'
                : 'SHORTAGE'
          }
        }

        return {
          ...rx,
          stock_readiness: stockReadiness,
          shortage_item_count: shortageCount,
          alternative_eligible_count: altEligibleCount,
          has_substitution_audit: subRxSet.has(rx.prescription_id),
          packing_status: packingStatus,
          packed_by_id: pack?.packed_by_id ?? null,
          packed_by_name: pack?.packed_by_name ?? null,
          packing_started_at: pack?.packing_started_at ?? null,
          packing_completed_at: pack?.packing_completed_at ?? null,
          attendant_name: pack?.attendant_name ?? null,
        }
      })
    },

    async getDispensingPrescriptionDetail(
      prescriptionId: string
    ): Promise<DispensingPrescriptionDetail | null> {
      const rxRows = await callRpc<PrescriptionSummary[]>(
        'get_prescription_by_id',
        { p_prescription_id: prescriptionId },
        'Failed to load prescription details.'
      )
      const prescription = Array.isArray(rxRows) ? rxRows[0] : rxRows
      if (!prescription) return null

      const [rxItems, meta, { medicines, batches }] = await Promise.all([
        callRpc<PrescriptionItemDetail[]>(
          'get_prescription_items',
          { p_prescription_id: prescriptionId },
          'Failed to load prescription items.'
        ),
        callRpc<DispensingMetadataRpcPayload>(
          'get_pharmacy_dispensing_metadata',
          { p_prescription_id: prescriptionId },
          'Failed to load dispensing metadata.'
        ),
        fetchMedicinesAndBatches(),
      ])

      const todayIST = getTodayISTDate()
      const medMap = new Map(medicines.map((m) => [m.id, m]))
      const formMap = new Map<string, PreviewFormulationMetadata>(
        (meta?.formulations ?? []).map((f) => [f.medicine_id, f])
      )
      const pack = (meta?.packing_states ?? [])[0] ?? null
      const approvals = meta?.approvals ?? []
      const allocations = meta?.allocations ?? []

      const substitutionAudits: PreviewSubstitutionAuditRecord[] = []
      const subAuditByItem = new Map<string, PreviewSubstitutionAuditRecord>()

      for (const alloc of allocations) {
        if (!alloc.is_substituted) continue
        const existingAudit = subAuditByItem.get(alloc.prescription_item_id)
        if (existingAudit) {
          existingAudit.quantity += alloc.quantity
          existingAudit.allocated_batches.push({
            batch_id: alloc.batch_id,
            batch_number: alloc.batch_number,
            quantity: alloc.quantity,
          })
        } else {
          const audit: PreviewSubstitutionAuditRecord = {
            id: alloc.id,
            prescription_id: alloc.prescription_id,
            prescription_item_id: alloc.prescription_item_id,
            original_medicine_id: alloc.original_medicine_id,
            original_medicine_name: alloc.original_medicine_name,
            actual_dispensed_medicine_id: alloc.actual_dispensed_medicine_id,
            actual_dispensed_medicine_name: alloc.actual_dispensed_medicine_name,
            quantity: alloc.quantity,
            substitution_reason: alloc.substitution_reason ?? '',
            pharmacist_actor_id: alloc.dispensed_by,
            pharmacist_actor_name: alloc.dispensed_by_name,
            approval_reference: alloc.approval_reference ?? '',
            approval_status: 'PRE_AUTHORIZED_PREVIEW',
            timestamp: alloc.dispensed_at,
            allocated_batches: [
              {
                batch_id: alloc.batch_id,
                batch_number: alloc.batch_number,
                quantity: alloc.quantity,
              },
            ],
          }
          subAuditByItem.set(alloc.prescription_item_id, audit)
          substitutionAudits.push(audit)
        }
      }

      let shortageCount = 0
      let altEligibleCount = 0

      const evaluatedItems: DispensingItemEvaluation[] = (rxItems ?? []).map(
        (item) => {
          const med = medMap.get(item.medicine_id)
          const fefoPlan = computeFefoAllocation(
            med,
            batches,
            item.quantity,
            todayIST
          )
          const expiredStock = batches
            .filter(
              (b) =>
                b.medicine_id === item.medicine_id &&
                b.quantity > 0 &&
                b.expiry_date < todayIST
            )
            .reduce((sum, b) => sum + b.quantity, 0)

          const alternatives: AlternativeMedicineSuggestion[] = []
          if (!fefoPlan.is_fulfilled && prescription.status === 'PENDING') {
            shortageCount += 1
            const origForm = formMap.get(item.medicine_id)
            if (origForm?.is_verified) {
              for (const cand of medicines) {
                if (cand.id === item.medicine_id || !cand.is_active) continue
                const candForm = formMap.get(cand.id)
                if (!areFormulationsVerifiedEquivalent(origForm, candForm) || !candForm) {
                  continue
                }
                const candFefo = computeFefoAllocation(
                  cand,
                  batches,
                  item.quantity,
                  todayIST
                )
                if (!candFefo.is_fulfilled) continue

                const matchingApproval = approvals.find(
                  (a) =>
                    a.approved_for_item_id === item.item_id &&
                    a.approved_alternative_medicine_id === cand.id
                )

                const approvalRec: PreviewPrescriberApprovalRecord | null =
                  matchingApproval
                    ? {
                        approval_reference: matchingApproval.approval_reference,
                        prescriber_name: matchingApproval.prescriber_name,
                        approved_for_prescription_id:
                          matchingApproval.approved_for_prescription_id,
                        approved_for_item_id: matchingApproval.approved_for_item_id,
                        original_medicine_id: matchingApproval.original_medicine_id,
                        approved_alternative_medicine_id:
                          matchingApproval.approved_alternative_medicine_id,
                        status: 'PRE_AUTHORIZED_PREVIEW',
                        authorized_at: matchingApproval.authorized_at,
                        notes: matchingApproval.notes,
                      }
                    : null

                alternatives.push({
                  original_medicine_id: item.medicine_id,
                  original_medicine_name: item.medicine_name,
                  alternative_medicine_id: cand.id,
                  alternative_medicine_name: cand.name,
                  alternative_brand: cand.brand,
                  alternative_generic_name: cand.generic_name,
                  alternative_unit: cand.unit,
                  matching_formulation: candForm,
                  available_usable_quantity: candFefo.total_usable_available,
                  required_quantity: item.quantity,
                  unit_selling_price: candFefo.slices[0]?.selling_price ?? null,
                  fefo_preview: candFefo,
                  reason: `Verified formulation match (${candForm.strength} ${candForm.dosage_form}, ${candForm.administration_route}, ${candForm.release_mechanism}).`,
                  requires_professional_verification: true,
                  preview_prescriber_approval: approvalRec,
                })
              }
            }
            if (alternatives.length > 0) altEligibleCount += 1
          }

          return {
            ...item,
            medicine_is_active: med?.is_active ?? false,
            available_usable_stock: fefoPlan.total_usable_available,
            expired_stock: expiredStock,
            shortage_quantity: fefoPlan.shortage_quantity,
            fefo_plan: fefoPlan,
            alternatives,
            needs_emf_escalation:
              prescription.status === 'PENDING' &&
              !fefoPlan.is_fulfilled &&
              alternatives.length === 0,
            active_emergency_request_id: null,
            substitution_audit: subAuditByItem.get(item.item_id) ?? null,
          }
        }
      )

      const stockReadiness: DispensingStockReadiness =
        prescription.status === 'DISPENSED'
          ? 'DISPENSED'
          : prescription.status === 'CANCELLED'
            ? 'CANCELLED'
            : shortageCount === 0
              ? 'READY'
              : altEligibleCount === shortageCount
                ? 'ALTERNATIVE_AVAILABLE'
                : 'SHORTAGE'

      let billingHandoff: DispensingBillingHandoff | null = null
      if (prescription.status === 'DISPENSED' && allocations.length > 0) {
        const billingItems: DispensingBillingLineItem[] = allocations.map((a) => ({
          source_line_reference: `DISPENSE:${prescription.prescription_id}:${a.prescription_item_id}:${a.batch_id}`,
          prescription_item_id: a.prescription_item_id,
          original_medicine_id: a.original_medicine_id,
          actual_dispensed_medicine_id: a.actual_dispensed_medicine_id,
          actual_dispensed_medicine_name: a.actual_dispensed_medicine_name,
          is_substituted: a.is_substituted,
          batch_id: a.batch_id,
          batch_number: a.batch_number,
          quantity: a.quantity,
          unit_selling_price: Number(a.unit_selling_price),
          line_total: Number(a.line_total),
        }))
        billingHandoff = {
          source_reference: `DISPENSE:${prescription.prescription_id}`,
          prescription_id: prescription.prescription_id,
          patient_id: prescription.patient_id,
          patient_name: prescription.patient_name,
          patient_mrn: prescription.patient_mrn,
          dispensed_at: prescription.dispensed_at ?? allocations[0].dispensed_at,
          dispensed_by: allocations[0].dispensed_by,
          dispensed_by_name: allocations[0].dispensed_by_name,
          items: billingItems,
          estimated_total: billingItems.reduce((s, i) => s + i.line_total, 0),
        }
      }

      return {
        prescription,
        items: evaluatedItems,
        stock_readiness: stockReadiness,
        can_dispense_as_prescribed:
          prescription.status === 'PENDING' && shortageCount === 0,
        packing_status:
          prescription.status === 'DISPENSED'
            ? 'DISPENSED'
            : (pack?.packing_status ?? 'NEW_PRESCRIPTION'),
        packed_by_id: pack?.packed_by_id ?? null,
        packed_by_name: pack?.packed_by_name ?? null,
        packing_started_at: pack?.packing_started_at ?? null,
        packing_completed_at: pack?.packing_completed_at ?? null,
        attendant_name: pack?.attendant_name ?? null,
        substitution_audits: substitutionAudits,
        billing_handoff: billingHandoff,
      }
    },

    async getDispensingQueueSummary(): Promise<DispensingQueueSummary> {
      const queue = await repo.listDispensingPrescriptions()
      const pending = queue.filter((q) => q.status === 'PENDING')
      return {
        total_prescriptions: queue.length,
        pending_prescriptions: pending.length,
        ready_to_dispense_count: pending.filter(
          (q) => q.stock_readiness === 'READY'
        ).length,
        shortage_prescriptions_count: pending.filter(
          (q) =>
            q.stock_readiness === 'SHORTAGE' ||
            q.stock_readiness === 'ALTERNATIVE_AVAILABLE'
        ).length,
        dispensed_prescriptions: queue.filter((q) => q.status === 'DISPENSED')
          .length,
        cancelled_prescriptions: queue.filter((q) => q.status === 'CANCELLED')
          .length,
      }
    },

    async dispensePrescription(
      input: DispensePrescriptionInput,
      _actor: PharmacyActorContext
    ): Promise<DispensePrescriptionResult> {
      void _actor
      const payload = await callRpc<DispenseFefoRpcPayload>(
        'dispense_prescription_fefo',
        {
          p_prescription_id: input.prescription_id,
          p_substitutions: input.substitutions ?? [],
        },
        'Failed to dispense prescription.'
      )

      const detail = await repo.getDispensingPrescriptionDetail(
        input.prescription_id
      )
      if (!detail) {
        throw new PharmacyRepositoryError(
          'NOT_FOUND',
          'Dispensed prescription could not be reloaded.'
        )
      }

      return {
        prescription: detail.prescription,
        transaction_ids: payload.transaction_ids ?? [],
        substitution_audits: detail.substitution_audits,
        billing_handoff: detail.billing_handoff ?? payload.billing_handoff,
      }
    },

    async startPrescriptionPacking(
      prescriptionId: string,
      _actor: PharmacyActorContext
    ): Promise<DispensingPrescriptionDetail> {
      void _actor
      await callRpc(
        'start_prescription_packing',
        { p_prescription_id: prescriptionId },
        'Failed to start prescription packing.'
      )
      const detail = await repo.getDispensingPrescriptionDetail(prescriptionId)
      if (!detail) {
        throw new PharmacyRepositoryError('NOT_FOUND', 'Prescription not found.')
      }
      return detail
    },

    async completePrescriptionPacking(
      prescriptionId: string,
      _actor: PharmacyActorContext
    ): Promise<DispensingPrescriptionDetail> {
      void _actor
      await callRpc(
        'complete_prescription_packing',
        { p_prescription_id: prescriptionId },
        'Failed to mark prescription ready for collection.'
      )
      const detail = await repo.getDispensingPrescriptionDetail(prescriptionId)
      if (!detail) {
        throw new PharmacyRepositoryError('NOT_FOUND', 'Prescription not found.')
      }
      return detail
    },

    async listPrescriptionNotifications(): Promise<
      PreviewPrescriptionNotification[]
    > {
      const rows = await callRpc<PharmacistNotificationRpcRow[]>(
        'get_pharmacist_prescription_notifications',
        { p_limit: 30 },
        'Failed to load pharmacist prescription notifications.'
      )
      return (rows ?? []).map((r) => ({
        id: r.id,
        prescription_id: r.prescription_id,
        dedupe_key: r.dedupe_key,
        title: r.title,
        body: r.body,
        type: r.type,
        is_read: r.is_read,
        created_at: r.created_at,
      }))
    },

    async markPrescriptionNotificationRead(
      notificationId: string
    ): Promise<void> {
      await callRpc(
        'mark_pharmacist_notification_read',
        { p_notification_id: notificationId },
        'Failed to mark notification as read.'
      )
    },

    async markAllPrescriptionNotificationsRead(): Promise<void> {
      await callRpc(
        'mark_pharmacist_notification_read',
        { p_notification_id: null },
        'Failed to mark all notifications as read.'
      )
    },

    async ensurePrescriptionNotification(
      prescriptionId: string
    ): Promise<PreviewPrescriptionNotification | null> {
      const rows = await callRpc<PharmacistNotificationRpcRow[]>(
        'ensure_pharmacist_prescription_notification',
        { p_prescription_id: prescriptionId },
        'Failed to create prescription notification.'
      )
      const row = Array.isArray(rows) ? rows[0] : rows
      if (!row) return null
      return {
        id: row.id,
        prescription_id: row.prescription_id,
        dedupe_key: row.dedupe_key,
        title: row.title,
        body: row.body,
        type: row.type,
        is_read: row.is_read,
        created_at: row.created_at,
      }
    },

    // ─── Phase 09B.4: Live EMF, Automatic Store Hopping & Secure OTP Pickup ───

    async listEmergencyRequests(
      filters?: EmergencyQueueFilters
    ): Promise<EmergencyRequestQueueItem[]> {
      await callRpc('reconcile_expired_emf_offers', { p_request_id: null }).catch(() => 0)
      const rows = await callRpc<LiveEmfRequestRow[]>(
        'get_emf_requests',
        {
          p_fulfillment_mode:
            filters?.fulfillmentMode && filters.fulfillmentMode !== 'all'
              ? filters.fulfillmentMode
              : null,
        },
        'Failed to load emergency requests.'
      )
      let items = (rows ?? []).map(mapEmfRowToDetail)

      if (filters?.status && filters.status !== 'all') {
        items = items.filter((i) => i.status === filters.status)
      }
      if (filters?.priority && filters.priority !== 'all') {
        items = items.filter((i) => i.priority === filters.priority)
      }
      if (filters?.search) {
        const q = filters.search.trim().toLowerCase()
        items = items.filter(
          (i) =>
            i.medicine_name.toLowerCase().includes(q) ||
            i.id.toLowerCase().includes(q) ||
            (i.active_partner_store_name?.toLowerCase().includes(q) ?? false)
        )
      }
      return items
    },

    async getEmergencyRequestById(
      requestId: string
    ): Promise<EmergencyRequestDetail | null> {
      await callRpc('reconcile_expired_emf_offers', { p_request_id: requestId }).catch(() => 0)
      const rows = await callRpc<LiveEmfRequestRow[]>(
        'get_emf_requests',
        { p_fulfillment_mode: null },
        'Failed to load emergency request detail.'
      )
      const match = (rows ?? []).find((r) => r.id === requestId)
      return match ? mapEmfRowToDetail(match) : null
    },

    async getEmergencyQueueSummary(): Promise<EmergencyQueueSummary> {
      const items = await repo.listEmergencyRequests()
      const active = items.filter(
        (i) => i.status !== 'FULFILLED' && i.status !== 'CANCELLED' && i.status !== 'REJECTED'
      )
      return {
        total_requests: items.length,
        active_unresolved_count: active.length,
        pending_count: items.filter((i) => i.status === 'PENDING').length,
        accepted_count: items.filter((i) => i.status === 'ACCEPTED').length,
        partially_fulfilled_count: items.filter((i) => i.status === 'PARTIALLY_FULFILLED').length,
        fulfilled_count: items.filter((i) => i.status === 'FULFILLED').length,
        critical_active_count: active.filter((i) => i.priority === 'CRITICAL').length,
        nearby_pickup_active_count: active.filter((i) => i.fulfillment_mode === 'NEARBY_STORE_PICKUP').length,
        unresolved_hopping_count: active.filter((i) => i.operational_status === 'UNRESOLVED').length,
      }
    },

    async createEmergencyRequest(
      input: CreateEmergencyRequestInput,
      _actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      void _actor
      const reqId = await callRpc<string>(
        'create_hospital_procurement_request',
        {
          p_medicine_id: input.medicine_id,
          p_quantity_needed: input.quantity_needed,
          p_priority: input.priority,
          p_reason: input.reason,
          p_needed_by: input.needed_by ?? null,
          p_linked_prescription_id: input.linked_prescription_id ?? null,
          p_linked_prescription_item_id: input.linked_prescription_item_id ?? null,
        },
        'Failed to create hospital procurement request.'
      )
      const detail = await repo.getEmergencyRequestById(reqId)
      if (!detail) throw new PharmacyRepositoryError('NOT_FOUND', 'Created emergency request not found.')
      return detail
    },

    async recordSupplierConfirmation() {
      notImplementedForPhase('Manual supplier confirmation event')
    },

    async receiveEmergencyProcurement(
      input: ReceiveEmergencyProcurementInput,
      _actor: PharmacyActorContext
    ): Promise<ReceiveEmergencyProcurementResult> {
      void _actor
      const res = await callRpc<{ request_id: string; batch_id: string; transaction_id: string }>(
        'receive_emf_hospital_procurement',
        {
          p_request_id: input.request_id,
          p_supplier_id: input.supplier_id,
          p_batch_number: input.batch_number,
          p_quantity: input.quantity,
          p_unit_cost: input.unit_cost,
          p_selling_price: input.selling_price,
          p_expiry_date: input.expiry_date,
          p_manufacture_date: input.manufacture_date ?? null,
          p_notes: input.notes ?? null,
        },
        'Failed to receive emergency procurement stock.'
      )
      const [request, batch, txns] = await Promise.all([
        repo.getEmergencyRequestById(res.request_id),
        repo.getBatchById(res.batch_id),
        repo.listStockTransactions({ batchId: res.batch_id, limit: 5 }),
      ])
      const txn = txns.find((t) => t.id === res.transaction_id) ?? txns[0]
      if (!request || !batch || !txn) {
        throw new PharmacyRepositoryError('NOT_FOUND', 'Procurement committed, but refreshed records could not be loaded.')
      }
      return { request, batch, transaction: txn }
    },

    async cancelEmergencyRequest() {
      notImplementedForPhase('Emergency cancellation')
    },

    async listPartnerMedicalStores(): Promise<PartnerMedicalStore[]> {
      // Try dedicated operator-scoped read RPC if deployed; otherwise derive active
      // partner stores honestly from live NEARBY_STORE_PICKUP requests (never fabricates data).
      try {
        const rpcStores = await callRpc<PartnerMedicalStore[]>(
          'get_partner_stores_for_operator',
          {},
          'Failed to load partner medical stores.'
        )
        if (Array.isArray(rpcStores)) {
          return rpcStores
        }
      } catch {
        // Fallback below uses deployed get_emf_requests('NEARBY_STORE_PICKUP') without bypassing RLS.
      }

      const rows = await callRpc<LiveEmfRequestRow[]>(
        'get_emf_requests',
        { p_fulfillment_mode: 'NEARBY_STORE_PICKUP' },
        'Failed to load live partner store requests.'
      )

      const storeMap = new Map<string, PartnerMedicalStore>()
      for (const row of rows ?? []) {
        if (row.accepted_store_id && !storeMap.has(row.accepted_store_id)) {
          const acceptedOffer = (row.offers ?? []).find(
            (o) => o.store_id === row.accepted_store_id
          )
          storeMap.set(row.accepted_store_id, {
            id: row.accepted_store_id,
            name: row.accepted_store_name ?? 'Partner Medical Store',
            address: row.accepted_store_address ?? 'Registered Partner Store',
            phone: row.accepted_store_phone ?? '—',
            contact_person: 'Authorized Store Operator',
            latitude: FICTIONAL_HOSPITAL_LOCATION.latitude,
            longitude: FICTIONAL_HOSPITAL_LOCATION.longitude,
            is_active: true,
            is_open_now: true,
            operating_hours: '24x7',
            supported_categories: ['MEDICINE', 'MEDICAL_EQUIPMENT', 'MEDICAL_SUPPLIES'],
            distance_km: Number(acceptedOffer?.distance_km ?? 0),
            inventory: [],
          })
        }

        for (const offer of row.offers ?? []) {
          if (!storeMap.has(offer.store_id)) {
            storeMap.set(offer.store_id, {
              id: offer.store_id,
              name: offer.store_name ?? 'Partner Medical Store',
              address: 'Registered Partner Store',
              phone: '—',
              contact_person: 'Authorized Store Operator',
              latitude: FICTIONAL_HOSPITAL_LOCATION.latitude,
              longitude: FICTIONAL_HOSPITAL_LOCATION.longitude,
              is_active: true,
              is_open_now: true,
              operating_hours: '24x7',
              supported_categories: ['MEDICINE', 'MEDICAL_EQUIPMENT', 'MEDICAL_SUPPLIES'],
              distance_km: Number(offer.distance_km ?? 0),
              inventory: [],
            })
          }
        }
      }

      return Array.from(storeMap.values()).sort(
        (a, b) => a.distance_km - b.distance_km
      )
    },

    async getPartnerStoreSimulatorOverview(
      storeId?: string,
      nowMs: number = Date.now()
    ): Promise<PartnerStoreSimulatorOverview> {
      await callRpc('reconcile_expired_emf_offers', { p_request_id: null }).catch(() => 0)

      const [baseStores, rows] = await Promise.all([
        repo.listPartnerMedicalStores(),
        callRpc<LiveEmfRequestRow[]>(
          'get_emf_requests',
          { p_fulfillment_mode: 'NEARBY_STORE_PICKUP' },
          'Failed to load nearby pickup requests.'
        ),
      ])

      // Merge any store appearing in live offers/accepted orders so store switcher is always complete
      const storeMap = new Map<string, PartnerMedicalStore>()
      for (const s of baseStores) {
        storeMap.set(s.id, s)
      }
      for (const row of rows ?? []) {
        if (row.accepted_store_id && !storeMap.has(row.accepted_store_id)) {
          const acceptedOffer = (row.offers ?? []).find(
            (o) => o.store_id === row.accepted_store_id
          )
          storeMap.set(row.accepted_store_id, {
            id: row.accepted_store_id,
            name: row.accepted_store_name ?? 'Partner Medical Store',
            address: row.accepted_store_address ?? 'Registered Partner Store',
            phone: row.accepted_store_phone ?? '—',
            contact_person: 'Authorized Store Operator',
            latitude: FICTIONAL_HOSPITAL_LOCATION.latitude,
            longitude: FICTIONAL_HOSPITAL_LOCATION.longitude,
            is_active: true,
            is_open_now: true,
            operating_hours: '24x7',
            supported_categories: ['MEDICINE', 'MEDICAL_EQUIPMENT', 'MEDICAL_SUPPLIES'],
            distance_km: Number(acceptedOffer?.distance_km ?? 0),
            inventory: [],
          })
        }
        for (const offer of row.offers ?? []) {
          if (!storeMap.has(offer.store_id)) {
            storeMap.set(offer.store_id, {
              id: offer.store_id,
              name: offer.store_name ?? 'Partner Medical Store',
              address: 'Registered Partner Store',
              phone: '—',
              contact_person: 'Authorized Store Operator',
              latitude: FICTIONAL_HOSPITAL_LOCATION.latitude,
              longitude: FICTIONAL_HOSPITAL_LOCATION.longitude,
              is_active: true,
              is_open_now: true,
              operating_hours: '24x7',
              supported_categories: ['MEDICINE', 'MEDICAL_EQUIPMENT', 'MEDICAL_SUPPLIES'],
              distance_km: Number(offer.distance_km ?? 0),
              inventory: [],
            })
          }
        }
      }

      const stores = Array.from(storeMap.values()).sort(
        (a, b) => a.distance_km - b.distance_km
      )
      const activeStores = stores.filter((s) => s.is_active)
      const selectedStore =
        stores.find((s) => s.id === storeId) ??
        activeStores[0] ??
        stores[0]
      const selectedStoreId = selectedStore?.id ?? ''

      const incomingOffers: PartnerStoreSimulatorOverview['incoming_offers'] = []
      const activeAccepted: PartnerStoreSimulatorOverview['active_accepted'] = []
      const completedRequests: PartnerStoreSimulatorOverview['completed_requests'] =
        []

      for (const row of rows ?? []) {
        const refCode = `EMF-${row.id.slice(0, 8).toUpperCase()}`
        const opStatus = row.operational_status ?? 'SEARCHING'
        const itemCategory = (row.item_category ?? 'MEDICINE') as EmergencyItemCategory
        const itemName = row.item_name ?? 'Unknown Item'
        const itemUnit = row.item_unit ?? 'units'
        const priority = (row.priority ?? 'HIGH') as EmergencyPriority
        const requiresRx = itemCategory === 'MEDICINE'

        if (opStatus === 'AWAITING_STORE_RESPONSE') {
          const activeOffer = (row.offers ?? []).find(
            (o) =>
              o.store_id === selectedStoreId && o.result === 'PENDING_RESPONSE'
          )
          if (activeOffer) {
            const invItem = selectedStore?.inventory.find(
              (i) => i.item_key === (row.item_key ?? row.medicine_id ?? '')
            )
            const expiresMs = Date.parse(activeOffer.expires_at)
            const remainingSec = Number.isNaN(expiresMs)
              ? 0
              : Math.max(0, Math.ceil((expiresMs - nowMs) / 1000))
            incomingOffers.push({
              request_id: row.id,
              request_reference: refCode,
              item_name: itemName,
              item_category: itemCategory,
              quantity_needed: row.quantity_needed,
              unit: itemUnit,
              priority,
              requires_prescription: requiresRx,
              attempt_number: activeOffer.attempt_number,
              offered_at: activeOffer.offered_at,
              expires_at: activeOffer.expires_at,
              remaining_response_seconds: remainingSec,
              store_available_quantity:
                invItem?.available_quantity ?? row.quantity_needed,
              patient_name: row.patient_name ?? null,
              attendant_name: row.attendant_name ?? null,
            })
          }
        } else if (
          row.accepted_store_id === selectedStoreId &&
          (opStatus === 'ACCEPTED' ||
            opStatus === 'PACKING' ||
            opStatus === 'READY_FOR_PICKUP')
        ) {
          activeAccepted.push({
            request_id: row.id,
            request_reference: refCode,
            item_name: itemName,
            item_category: itemCategory,
            quantity_needed: row.quantity_needed,
            unit: itemUnit,
            priority,
            requires_prescription: requiresRx,
            prescription_verified: Boolean(row.prescription_verified_for_pickup),
            prescription_verified_at: row.prescription_verified_at ?? null,
            operational_status: opStatus,
            collection_reference: row.collection_reference ?? null,
            otp_expires_at: null,
            otp_attempts_remaining: opStatus === 'READY_FOR_PICKUP' ? 5 : null,
            otp_max_attempts: opStatus === 'READY_FOR_PICKUP' ? 5 : null,
            otp_is_expired: false,
            otp_is_locked: false,
            patient_name: row.patient_name ?? null,
            attendant_name: row.attendant_name ?? null,
            updated_at: row.updated_at,
          })
        } else if (
          row.accepted_store_id === selectedStoreId &&
          opStatus === 'COLLECTED'
        ) {
          completedRequests.push({
            request_id: row.id,
            request_reference: refCode,
            item_name: itemName,
            quantity_needed: row.quantity_needed,
            unit: itemUnit,
            requires_prescription: requiresRx,
            prescription_verified: Boolean(row.prescription_verified_for_pickup),
            patient_name: row.patient_name ?? null,
            attendant_name: row.attendant_name ?? null,
            collected_by_type: (row.collected_by_type ?? null) as PickupCollectorType | null,
            collected_by_name: row.collected_by_name ?? null,
            collected_at: row.collected_at ?? null,
          })
        }
      }

      return {
        hospital_location: { ...FICTIONAL_HOSPITAL_LOCATION },
        stores,
        selected_store_id: selectedStoreId,
        incoming_offers: incomingOffers,
        active_accepted: activeAccepted,
        completed_requests: completedRequests,
      }
    },

    async createNearbyPickupRequest(
      input: CreateNearbyPickupRequestInput,
      _actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      void _actor
      let itemName = input.item_key
      let itemUnit = 'units'
      if (input.item_category !== 'MEDICINE') {
        const eq = PREVIEW_EQUIPMENT_CATALOG.find((e) => e.id === input.item_key)
        if (eq) {
          itemName = eq.name
          itemUnit = eq.unit
        }
      }
      const reqId = await callRpc<string>(
        'create_nearby_pickup_request',
        {
          p_item_category: input.item_category,
          p_item_key: input.item_key,
          p_item_name: itemName,
          p_item_unit: itemUnit,
          p_quantity_needed: input.quantity_needed,
          p_priority: input.priority,
          p_reason: input.reason,
          p_search_radius_km: input.search_radius_km ?? 5,
          p_response_timeout_seconds: input.response_timeout_seconds ?? 120,
          p_linked_prescription_id: input.linked_prescription_id ?? null,
          p_linked_prescription_item_id: input.linked_prescription_item_id ?? null,
          p_patient_id: input.patient_id ?? null,
          p_attendant_name: input.attendant_name ?? null,
        },
        'Failed to create nearby store pickup request.'
      )
      const detail = await repo.getEmergencyRequestById(reqId)
      if (!detail) throw new PharmacyRepositoryError('NOT_FOUND', 'Created nearby pickup request not found.')
      return detail
    },

    async reconcileEmergencyRequestTimeouts(requestId?: string): Promise<number> {
      const count = await callRpc<number>(
        'reconcile_expired_emf_offers',
        { p_request_id: requestId ?? null },
        'Failed to reconcile expired EMF offers.'
      )
      return Number(count ?? 0)
    },

    async simulateEmergencyOfferTimeout(requestId: string): Promise<EmergencyRequestDetail> {
      await repo.reconcileEmergencyRequestTimeouts(requestId)
      const detail = await repo.getEmergencyRequestById(requestId)
      if (!detail) throw new PharmacyRepositoryError('NOT_FOUND', 'Emergency request not found.')
      return detail
    },

    async respondToPartnerStoreOffer(
      input: PartnerStoreRespondInput,
      _actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      void _actor
      await callRpc(
        'respond_to_emf_store_offer',
        {
          p_request_id: input.request_id,
          p_store_id: input.store_id,
          p_decision: input.decision,
          p_notes: input.notes ?? null,
        },
        'Failed to respond to store offer.'
      )
      const detail = await repo.getEmergencyRequestById(input.request_id)
      if (!detail) throw new PharmacyRepositoryError('NOT_FOUND', 'Emergency request not found.')
      return detail
    },

    async updatePartnerStorePackingStatus(
      input: PartnerStoreUpdatePackingInput,
      _actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      void _actor
      if (input.action === 'COMPLETE_COLLECTION') {
        const otp = input.pickup_otp?.trim() ?? ''
        const result = await callRpc<{
          verified: boolean
          reason: string
          attempts_remaining: number
          is_locked: boolean
        }>(
          'complete_emf_otp_collection_v2',
          {
            p_request_id: input.request_id,
            p_store_id: input.store_id,
            p_submitted_otp_code: otp,
            p_collector_type: input.collector_type ?? 'PATIENT',
            p_collector_name: input.collector_name ?? '',
            p_notes: input.notes ?? null,
          },
          'Failed to complete OTP collection.'
        )
        if (!result?.verified) {
          throw new PharmacyRepositoryError(
            'VALIDATION_ERROR',
            `OTP verification failed (${result?.reason ?? 'INVALID_OTP'}). Remaining attempts: ${result?.attempts_remaining ?? 0}.`
          )
        }
      } else {
        // When the operator explicitly checked the Verify Prescription checkbox during
        // START_PACKING or MARK_READY_FOR_PICKUP, persist prescription verification
        // server-side via the dedicated RPC action before transitioning status.
        // Never called when input.prescription_verified is false/omitted.
        if (
          input.prescription_verified === true &&
          (input.action === 'START_PACKING' ||
            input.action === 'MARK_READY_FOR_PICKUP')
        ) {
          await callRpc(
            'update_emf_store_packing_v2',
            {
              p_request_id: input.request_id,
              p_store_id: input.store_id,
              p_action: 'RECORD_PRESCRIPTION_VERIFICATION',
              p_notes: input.notes ?? null,
            },
            'Failed to record partner pharmacist prescription verification.'
          )
        }

        await callRpc(
          'update_emf_store_packing_v2',
          {
            p_request_id: input.request_id,
            p_store_id: input.store_id,
            p_action: input.action,
            p_notes: input.notes ?? null,
          },
          'Failed to update partner store packing status.'
        )
      }
      const detail = await repo.getEmergencyRequestById(input.request_id)
      if (!detail) throw new PharmacyRepositoryError('NOT_FOUND', 'Emergency request not found.')
      return detail
    },

    async getPatientPickupOtpPreview() {
      // Plaintext OTP is never stored in DB and never exposed to store operators.
      return null
    },

    async expandEmergencySearchRadius(
      input: ExpandEmergencyRadiusInput,
      _actor: PharmacyActorContext
    ): Promise<EmergencyRequestDetail> {
      void _actor
      await callRpc(
        'expand_emf_search_radius',
        {
          p_request_id: input.request_id,
          p_new_radius_km: input.new_radius_km ?? 10,
        },
        'Failed to expand search radius.'
      )
      const detail = await repo.getEmergencyRequestById(input.request_id)
      if (!detail) throw new PharmacyRepositoryError('NOT_FOUND', 'Emergency request not found.')
      return detail
    },

    async listPatientPickupHandoffs(): Promise<PatientPickupHandoff[]> {
      return []
    },

    async listPreviewPickupNotifications() {
      return []
    },
  }

  return repo
}
