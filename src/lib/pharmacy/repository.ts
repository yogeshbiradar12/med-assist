import type {
  CreateNearbyPickupRequestInput,
  ExpandEmergencyRadiusInput,
  PartnerMedicalStore,
  PartnerStoreRespondInput,
  PartnerStoreSimulatorOverview,
  PartnerStoreUpdatePackingInput,
  PatientPickupHandoff,
  PatientPickupOtpPreview,
  PreviewPickupNotification,
} from './emf-hopping-types'
import type {
  CancelEmergencyRequestInput,
  CreateEmergencyRequestInput,
  CreateSupplierInput,
  CreateSupplierListingInput,
  EmergencyQueueFilters,
  EmergencyQueueSummary,
  EmergencyRequestDetail,
  EmergencyRequestQueueItem,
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
  DispensingPrescriptionDetail,
  DispensingPrescriptionQueueItem,
  DispensingQueueFilters,
  DispensingQueueSummary,
  PreviewPrescriptionNotification,
} from './dispensing-types'
import type {
  AdjustStockInput,
  BatchListFilters,
  CreateMedicineInput,
  InventoryBatchWithDetails,
  MedicineListFilters,
  MedicineWithStockSummary,
  PharmacyActorContext,
  PharmacyDataSourceMode,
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
import { getIsolatedMockPharmacyRepository } from './mock-repository'

// ─── Replaceable Pharmacy Repository Contract ─────────────────────────────────

export interface PharmacyRepository {
  readonly mode: PharmacyDataSourceMode

  listMedicines(
    filters?: MedicineListFilters
  ): Promise<MedicineWithStockSummary[]>
  getMedicineById(medicineId: string): Promise<MedicineWithStockSummary | null>
  createMedicine(
    input: CreateMedicineInput,
    actor: PharmacyActorContext
  ): Promise<MedicineWithStockSummary>
  updateMedicine(
    input: UpdateMedicineInput,
    actor: PharmacyActorContext
  ): Promise<MedicineWithStockSummary>
  setMedicineActiveStatus(
    input: ToggleMedicineStatusInput,
    actor: PharmacyActorContext
  ): Promise<MedicineWithStockSummary>

  listBatches(filters?: BatchListFilters): Promise<InventoryBatchWithDetails[]>
  getBatchById(batchId: string): Promise<InventoryBatchWithDetails | null>
  receiveStock(
    input: ReceiveStockInput,
    actor: PharmacyActorContext
  ): Promise<StockMutationResult>
  adjustStock(
    input: AdjustStockInput,
    actor: PharmacyActorContext
  ): Promise<StockMutationResult>

  listStockTransactions(
    filters?: StockTransactionFilters
  ): Promise<StockTransactionWithDetails[]>
  getInventorySummary(): Promise<PharmacyInventorySummary>
  listActiveSuppliers(): Promise<PharmacySupplierOption[]>

  // Phase 03A + 03B: Prescription Dispensing & Smart Alternative Finder
  listDispensingPrescriptions(
    filters?: DispensingQueueFilters
  ): Promise<DispensingPrescriptionQueueItem[]>
  getDispensingPrescriptionDetail(
    prescriptionId: string
  ): Promise<DispensingPrescriptionDetail | null>
  getDispensingQueueSummary(): Promise<DispensingQueueSummary>
  dispensePrescription(
    input: DispensePrescriptionInput,
    actor: PharmacyActorContext
  ): Promise<DispensePrescriptionResult>

  // Phase 05B: Preview Packing Workflow & Prescription Notifications
  startPrescriptionPacking(
    prescriptionId: string,
    actor: PharmacyActorContext
  ): Promise<DispensingPrescriptionDetail>
  completePrescriptionPacking(
    prescriptionId: string,
    actor: PharmacyActorContext
  ): Promise<DispensingPrescriptionDetail>
  listPrescriptionNotifications(): Promise<PreviewPrescriptionNotification[]>
  markPrescriptionNotificationRead(notificationId: string): Promise<void>
  markAllPrescriptionNotificationsRead(): Promise<void>
  ensurePrescriptionNotification(
    prescriptionId: string
  ): Promise<PreviewPrescriptionNotification | null>

  // Phase 04: Supplier Management
  listSuppliers(filters?: SupplierListFilters): Promise<SupplierWithCatalog[]>
  getSupplierSummary(): Promise<SupplierSummary>
  createSupplier(
    input: CreateSupplierInput,
    actor: PharmacyActorContext
  ): Promise<SupplierWithCatalog>
  updateSupplier(
    input: UpdateSupplierInput,
    actor: PharmacyActorContext
  ): Promise<SupplierWithCatalog>
  setSupplierActiveStatus(
    input: ToggleSupplierStatusInput,
    actor: PharmacyActorContext
  ): Promise<SupplierWithCatalog>
  createSupplierListing(
    input: CreateSupplierListingInput,
    actor: PharmacyActorContext
  ): Promise<SupplierMedicineListing>
  updateSupplierListing(
    input: UpdateSupplierListingInput,
    actor: PharmacyActorContext
  ): Promise<SupplierMedicineListing>
  setSupplierListingActiveStatus(
    input: ToggleSupplierListingStatusInput,
    actor: PharmacyActorContext
  ): Promise<SupplierMedicineListing>

  // Phase 05: Emergency Medicine Finder & Hospital Procurement
  listEmergencyRequests(
    filters?: EmergencyQueueFilters
  ): Promise<EmergencyRequestQueueItem[]>
  getEmergencyRequestById(
    requestId: string
  ): Promise<EmergencyRequestDetail | null>
  getEmergencyQueueSummary(): Promise<EmergencyQueueSummary>
  createEmergencyRequest(
    input: CreateEmergencyRequestInput,
    actor: PharmacyActorContext
  ): Promise<EmergencyRequestDetail>
  recordSupplierConfirmation(
    input: RecordSupplierConfirmationInput,
    actor: PharmacyActorContext
  ): Promise<EmergencyRequestDetail>
  receiveEmergencyProcurement(
    input: ReceiveEmergencyProcurementInput,
    actor: PharmacyActorContext
  ): Promise<ReceiveEmergencyProcurementResult>
  cancelEmergencyRequest(
    input: CancelEmergencyRequestInput,
    actor: PharmacyActorContext
  ): Promise<EmergencyRequestDetail>

  // Phase 05C: Smart EMF Nearby-Store Hopping & Partner Store Simulator
  listPartnerMedicalStores(): Promise<PartnerMedicalStore[]>
  getPartnerStoreSimulatorOverview(
    storeId?: string,
    nowMs?: number
  ): Promise<PartnerStoreSimulatorOverview>
  createNearbyPickupRequest(
    input: CreateNearbyPickupRequestInput,
    actor: PharmacyActorContext,
    nowMs?: number
  ): Promise<EmergencyRequestDetail>
  reconcileEmergencyRequestTimeouts(
    requestId?: string,
    nowMs?: number
  ): Promise<number>
  simulateEmergencyOfferTimeout(
    requestId: string,
    actor: PharmacyActorContext
  ): Promise<EmergencyRequestDetail>
  respondToPartnerStoreOffer(
    input: PartnerStoreRespondInput,
    actor: PharmacyActorContext,
    nowMs?: number
  ): Promise<EmergencyRequestDetail>
  updatePartnerStorePackingStatus(
    input: PartnerStoreUpdatePackingInput,
    actor: PharmacyActorContext,
    nowMs?: number
  ): Promise<EmergencyRequestDetail>
  getPatientPickupOtpPreview(
    requestId: string,
    nowMs?: number
  ): Promise<PatientPickupOtpPreview | null>
  expandEmergencySearchRadius(
    input: ExpandEmergencyRadiusInput,
    actor: PharmacyActorContext,
    nowMs?: number
  ): Promise<EmergencyRequestDetail>
  listPatientPickupHandoffs(patientId?: string): Promise<PatientPickupHandoff[]>
  listPreviewPickupNotifications(
    patientId?: string
  ): Promise<PreviewPickupNotification[]>
}

// ─── Explicit Development-Only Mock Mode Resolution ───────────────────────────

/**
 * Explicit opt-in, development-only mock mode check.
 * Fails closed in production and whenever PHARMACY_MOCK_MODE is not explicitly "true".
 */
export function isPharmacyMockModeEnabled(): boolean {
  const env = process.env.NODE_ENV
  if (env !== 'development' && env !== 'test') {
    return false
  }

  if (process.env.PHARMACY_DATA_SOURCE === 'supabase') {
    return false
  }

  return process.env.PHARMACY_MOCK_MODE === 'true'
}

export function getPharmacyDataSourceMode(): PharmacyDataSourceMode {
  return isPharmacyMockModeEnabled() ? 'mock' : 'supabase'
}

/**
 * Returns the active PharmacyRepository for an authenticated actor.
 *
 * - Only returns the actor-isolated in-memory mock repository when NODE_ENV is
 *   development/test AND PHARMACY_MOCK_MODE="true" AND PHARMACY_DATA_SOURCE!=="supabase".
 * - In production, when opt-in is not set, or when live Supabase mode is selected,
 *   fails closed with an explicit PharmacyRepositoryError. Never silently substitutes
 *   mock data for live operations.
 */
export function getPharmacyRepository(actorId: string): PharmacyRepository {
  const env = process.env.NODE_ENV
  if (env !== 'development' && env !== 'test') {
    throw new PharmacyRepositoryError(
      'MOCK_MODE_DISABLED',
      'Pharmacy mock mode is disabled outside development. Wire the live Supabase pharmacy repository before deploying.'
    )
  }

  if (process.env.PHARMACY_DATA_SOURCE === 'supabase') {
    throw new PharmacyRepositoryError(
      'NOT_IMPLEMENTED',
      'Live Supabase pharmacy repository is not yet implemented. Do not fall back to mock data when live mode is selected.'
    )
  }

  if (process.env.PHARMACY_MOCK_MODE !== 'true') {
    throw new PharmacyRepositoryError(
      'MOCK_MODE_DISABLED',
      'Pharmacy mock preview mode is not enabled. Set PHARMACY_MOCK_MODE=true in local development to preview with fictional data.'
    )
  }

  return getIsolatedMockPharmacyRepository(actorId)
}
