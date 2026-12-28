import type {
  EmergencyRequest,
  EmergencyRequestEvent,
  EmergencyRequestStatus,
  InventoryBatch,
  Medicine,
  PrescriptionItemDetail,
  PrescriptionSummary,
  StockTransaction,
  Supplier,
  SupplierMedicine,
} from '@/types/database'
import type {
  DispensingBillingHandoff,
  PreviewFormulationMetadata,
  PreviewPackingStatus,
  PreviewPrescriberApprovalRecord,
  PreviewPrescriptionNotification,
  PreviewSubstitutionAuditRecord,
} from './dispensing-types'
import type { SupplierAvailabilityStatus } from './emf-types'
import type {
  EmergencyFulfillmentMode,
  EmergencyItemCategory,
  PartnerMedicalStore,
  PartnerStoreAttempt,
  PickupCollectorType,
  PreviewEmfOperationalStatus,
  PreviewPickupNotification,
} from './emf-hopping-types'
import {
  createInitialPartnerMedicalStores,
  FICTIONAL_HOSPITAL_LOCATION,
} from './emf-hopping-data'
import { enrichAndSortPartnerStores } from './emf-hopping-engine'
import { addDaysToISTDate, getTodayISTDate } from './utils'

// ─── Fictional Mock Actor & Seed State Type ───────────────────────────────────

export const MOCK_PHARMACIST_USER_ID = '91000000-0000-0000-0000-000000000001'
export const MOCK_PHARMACIST_NAME = 'Kavita Reddy (Preview)'

export type MockPrescriptionRecord = {
  summary: PrescriptionSummary
  items: PrescriptionItemDetail[]
}

export type MockSupplierListingRecord = SupplierMedicine & {
  is_active: boolean
  reported_available_quantity: number
  availability_status: SupplierAvailabilityStatus
  last_availability_confirmed_at: string | null
}

export type MockEmergencyRequestMeta = {
  linked_prescription_id: string | null
  linked_prescription_item_id: string | null
  selected_supplier_id: string | null
  procurement_reference: string | null
}

export type MockEmergencyEventRecord = EmergencyRequestEvent & {
  previous_status: EmergencyRequestStatus | null
  new_status: EmergencyRequestStatus | null
  procurement_reference: string | null
}

export type MockPrescriptionPackingState = {
  packing_status: PreviewPackingStatus
  packed_by_id: string | null
  packed_by_name: string | null
  packing_started_at: string | null
  packing_completed_at: string | null
  /** Preview-only optional attendant metadata (not a DB column). */
  attendant_name: string | null
}

export type MockEmergencyHoppingState = {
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
  current_store_id: string | null
  current_offer_expires_at: string | null
  accepted_store_id: string | null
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
  /** Server-side pickup OTP verification state (never exposed in medical store payloads). */
  pickup_otp_hash: string | null
  pickup_otp_salt: string | null
  pickup_otp_expires_at: string | null
  pickup_otp_attempts: number
  pickup_otp_max_attempts: number
  pickup_otp_used_at: string | null
  /** Strictly isolated for Admin-only Patient/Attendant Notification Preview modal. */
  pickup_otp_preview_plaintext: string | null
}

export type MockPharmacyState = {
  medicines: Medicine[]
  batches: InventoryBatch[]
  transactions: StockTransaction[]
  suppliers: Supplier[]
  supplierListings: MockSupplierListingRecord[]
  emergencyRequests: EmergencyRequest[]
  emergencyRequestMeta: Record<string, MockEmergencyRequestMeta>
  emergencyEvents: MockEmergencyEventRecord[]
  /** Phase 05C: Fictional partner medical stores & hopping metadata (preview-only). */
  partnerStores: PartnerMedicalStore[]
  emergencyHoppingMeta: Record<string, MockEmergencyHoppingState>
  previewPickupNotifications: PreviewPickupNotification[]
  actorNames: Record<string, string>
  /** Preview-only verified formulation metadata (NOT a live DB table/column). */
  formulationByMedicineId: Record<string, PreviewFormulationMetadata>
  prescriptions: MockPrescriptionRecord[]
  prescriptionPacking: Record<string, MockPrescriptionPackingState>
  prescriptionNotifications: PreviewPrescriptionNotification[]
  previewApprovals: PreviewPrescriberApprovalRecord[]
  substitutionAudits: PreviewSubstitutionAuditRecord[]
  billingHandoffs: Record<string, DispensingBillingHandoff>
}

// ─── Fictional Seed Factories (Aligned With 011_seed_data.sql) ────────────────

function toISTTimestamp(isoDate: string, time = '09:30:00'): string {
  return `${isoDate}T${time}+05:30`
}

/**
 * Generates a fresh, isolated fictional pharmacy dataset anchored to today's
 * IST date so expiring-soon (<= 30 days) and expired batch states remain accurate.
 */
export function createInitialMockPharmacyState(
  todayIST: string = getTodayISTDate()
): MockPharmacyState {
  const baseCreatedAt = toISTTimestamp(addDaysToISTDate(todayIST, -60), '08:00:00')

  const suppliers: Supplier[] = [
    {
      id: 'e1000000-0000-0000-0000-000000000001',
      name: 'Apex Pharma Distributors',
      contact_person: 'Ramesh Gupta',
      phone: '+91-99001-11001',
      email: 'ramesh@apexpharma.test',
      address: 'Industrial Area, Delhi',
      license_number: 'DL-PHARMA-20201',
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'e1000000-0000-0000-0000-000000000002',
      name: 'MedLine Supplies Pvt Ltd',
      contact_person: 'Sunita Sharma',
      phone: '+91-99001-22002',
      email: 'sunita@medlinesupply.test',
      address: 'Sector 18, Noida',
      license_number: 'UP-PHARMA-30312',
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'e1000000-0000-0000-0000-000000000003',
      name: 'HealthBridge Logistics',
      contact_person: 'Arun Verma',
      phone: '+91-99001-33003',
      email: 'arun@healthbridge.test',
      address: 'Andheri East, Mumbai',
      license_number: 'MH-PHARMA-40423',
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
  ]

  const supplierListings: MockSupplierListingRecord[] = [
    // Adrenaline 1mg/mL — HealthBridge (sufficient, CONFIRMED) & Apex (insufficient, MANUAL_REPORTED)
    {
      id: '51000000-0000-0000-0000-000000000001',
      supplier_id: 'e1000000-0000-0000-0000-000000000003',
      medicine_id: 'c1000000-0000-0000-0000-000000000006',
      unit_price: 41.5,
      lead_time_days: 1,
      is_preferred: true,
      is_active: true,
      reported_available_quantity: 50,
      availability_status: 'CONFIRMED',
      last_availability_confirmed_at: toISTTimestamp(todayIST, '08:30:00'),
      created_at: baseCreatedAt,
      updated_at: toISTTimestamp(todayIST, '08:30:00'),
    },
    {
      id: '51000000-0000-0000-0000-000000000002',
      supplier_id: 'e1000000-0000-0000-0000-000000000001',
      medicine_id: 'c1000000-0000-0000-0000-000000000006',
      unit_price: 44.0,
      lead_time_days: 2,
      is_preferred: false,
      is_active: true,
      reported_available_quantity: 2,
      availability_status: 'MANUAL_REPORTED',
      last_availability_confirmed_at: null,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    // Ciprofloxacin 500mg — Apex & MedLine
    {
      id: '51000000-0000-0000-0000-000000000003',
      supplier_id: 'e1000000-0000-0000-0000-000000000001',
      medicine_id: 'c1000000-0000-0000-0000-000000000009',
      unit_price: 6.9,
      lead_time_days: 1,
      is_preferred: true,
      is_active: true,
      reported_available_quantity: 200,
      availability_status: 'CONFIRMED',
      last_availability_confirmed_at: toISTTimestamp(addDaysToISTDate(todayIST, -1), '17:00:00'),
      created_at: baseCreatedAt,
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -1), '17:00:00'),
    },
    {
      id: '51000000-0000-0000-0000-000000000004',
      supplier_id: 'e1000000-0000-0000-0000-000000000002',
      medicine_id: 'c1000000-0000-0000-0000-000000000009',
      unit_price: 7.2,
      lead_time_days: 2,
      is_preferred: false,
      is_active: true,
      reported_available_quantity: 120,
      availability_status: 'MANUAL_REPORTED',
      last_availability_confirmed_at: null,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    // Morphine 10mg/mL — HealthBridge (preferred) & MedLine (alternate)
    {
      id: '51000000-0000-0000-0000-000000000005',
      supplier_id: 'e1000000-0000-0000-0000-000000000003',
      medicine_id: 'c1000000-0000-0000-0000-000000000010',
      unit_price: 74.0,
      lead_time_days: 1,
      is_preferred: true,
      is_active: true,
      reported_available_quantity: 30,
      availability_status: 'MANUAL_REPORTED',
      last_availability_confirmed_at: null,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: '51000000-0000-0000-0000-000000000006',
      supplier_id: 'e1000000-0000-0000-0000-000000000002',
      medicine_id: 'c1000000-0000-0000-0000-000000000010',
      unit_price: 78.0,
      lead_time_days: 2,
      is_preferred: false,
      is_active: true,
      reported_available_quantity: 25,
      availability_status: 'CONFIRMED',
      last_availability_confirmed_at: toISTTimestamp(todayIST, '09:00:00'),
      created_at: baseCreatedAt,
      updated_at: toISTTimestamp(todayIST, '09:00:00'),
    },
    // Amoxicillin 500mg — Apex
    {
      id: '51000000-0000-0000-0000-000000000007',
      supplier_id: 'e1000000-0000-0000-0000-000000000001',
      medicine_id: 'c1000000-0000-0000-0000-000000000001',
      unit_price: 6.4,
      lead_time_days: 2,
      is_preferred: true,
      is_active: true,
      reported_available_quantity: 500,
      availability_status: 'CONFIRMED',
      last_availability_confirmed_at: toISTTimestamp(addDaysToISTDate(todayIST, -2), '12:00:00'),
      created_at: baseCreatedAt,
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -2), '12:00:00'),
    },
  ]

  const medicines: Medicine[] = [
    {
      id: 'c1000000-0000-0000-0000-000000000001',
      name: 'Amoxicillin 500mg',
      generic_name: 'Amoxicillin',
      brand: 'Amoxil',
      category: 'ANTIBIOTIC',
      form: 'CAPSULE',
      strength: '500mg',
      unit: 'capsules',
      requires_prescription: true,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000002',
      name: 'Ibuprofen 400mg',
      generic_name: 'Ibuprofen',
      brand: 'Brufen',
      category: 'ANALGESIC',
      form: 'TABLET',
      strength: '400mg',
      unit: 'tablets',
      requires_prescription: false,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000003',
      name: 'Metformin 500mg',
      generic_name: 'Metformin HCl',
      brand: 'Glucophage',
      category: 'ANTIDIABETIC',
      form: 'TABLET',
      strength: '500mg',
      unit: 'tablets',
      requires_prescription: true,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000004',
      name: 'Atorvastatin 20mg',
      generic_name: 'Atorvastatin',
      brand: 'Lipitor',
      category: 'STATIN',
      form: 'TABLET',
      strength: '20mg',
      unit: 'tablets',
      requires_prescription: true,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000005',
      name: 'Omeprazole 20mg',
      generic_name: 'Omeprazole',
      brand: 'Prilosec',
      category: 'ANTACID',
      form: 'CAPSULE',
      strength: '20mg',
      unit: 'capsules',
      requires_prescription: false,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000006',
      name: 'Adrenaline 1mg/mL',
      generic_name: 'Epinephrine',
      brand: 'EpiPen',
      category: 'EMERGENCY',
      form: 'INJECTION',
      strength: '1mg/mL',
      unit: 'vials',
      requires_prescription: true,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000007',
      name: 'Normal Saline 0.9%',
      generic_name: 'Sodium Chloride',
      brand: null,
      category: 'IV_FLUID',
      form: 'INFUSION',
      strength: '0.9%',
      unit: 'bags',
      requires_prescription: true,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000008',
      name: 'Paracetamol 500mg',
      generic_name: 'Acetaminophen',
      brand: 'Calpol',
      category: 'ANALGESIC',
      form: 'TABLET',
      strength: '500mg',
      unit: 'tablets',
      requires_prescription: false,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000009',
      name: 'Ciprofloxacin 500mg',
      generic_name: 'Ciprofloxacin',
      brand: 'Cipro',
      category: 'ANTIBIOTIC',
      form: 'TABLET',
      strength: '500mg',
      unit: 'tablets',
      requires_prescription: true,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000010',
      name: 'Morphine 10mg/mL',
      generic_name: 'Morphine Sulfate',
      brand: null,
      category: 'OPIOID',
      form: 'INJECTION',
      strength: '10mg/mL',
      unit: 'ampoules',
      requires_prescription: true,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
    {
      id: 'c1000000-0000-0000-0000-000000000011',
      name: 'Ranitidine 150mg',
      generic_name: 'Ranitidine HCl',
      brand: 'Zinetac',
      category: 'ANTACID',
      form: 'TABLET',
      strength: '150mg',
      unit: 'tablets',
      requires_prescription: false,
      is_active: false,
      created_at: baseCreatedAt,
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -12), '14:15:00'),
    },
    // Verified generic equivalent for Ciprofloxacin 500mg (different brand, same formulation)
    {
      id: 'c1000000-0000-0000-0000-000000000012',
      name: 'Ciplox 500mg',
      generic_name: 'Ciprofloxacin',
      brand: 'Cipla',
      category: 'ANTIBIOTIC',
      form: 'TABLET',
      strength: '500mg',
      unit: 'tablets',
      requires_prescription: true,
      is_active: true,
      created_at: baseCreatedAt,
      updated_at: baseCreatedAt,
    },
  ]

  const batches: InventoryBatch[] = [
    // Amoxicillin: healthy batch + expiring soon batch
    {
      id: 'b2000000-0000-0000-0000-000000000001',
      medicine_id: 'c1000000-0000-0000-0000-000000000001',
      batch_number: 'AMX-2026-01',
      quantity: 120,
      unit_cost: 6.5,
      selling_price: 9.0,
      manufacture_date: addDaysToISTDate(todayIST, -120),
      expiry_date: addDaysToISTDate(todayIST, 240),
      supplier_id: 'e1000000-0000-0000-0000-000000000001',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -30), '10:00:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -30), '10:00:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -30), '10:00:00'),
    },
    {
      id: 'b2000000-0000-0000-0000-000000000002',
      medicine_id: 'c1000000-0000-0000-0000-000000000001',
      batch_number: 'AMX-2025-11',
      quantity: 24,
      unit_cost: 6.2,
      selling_price: 9.0,
      manufacture_date: addDaysToISTDate(todayIST, -340),
      expiry_date: addDaysToISTDate(todayIST, 14),
      supplier_id: 'e1000000-0000-0000-0000-000000000001',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -55), '11:30:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -55), '11:30:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -4), '16:10:00'),
    },
    // Ibuprofen: healthy stock
    {
      id: 'b2000000-0000-0000-0000-000000000003',
      medicine_id: 'c1000000-0000-0000-0000-000000000002',
      batch_number: 'IBU-2026-04',
      quantity: 180,
      unit_cost: 2.8,
      selling_price: 4.5,
      manufacture_date: addDaysToISTDate(todayIST, -90),
      expiry_date: addDaysToISTDate(todayIST, 365),
      supplier_id: 'e1000000-0000-0000-0000-000000000002',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -20), '09:45:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -20), '09:45:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -20), '09:45:00'),
    },
    // Metformin: healthy stock
    {
      id: 'b2000000-0000-0000-0000-000000000004',
      medicine_id: 'c1000000-0000-0000-0000-000000000003',
      batch_number: 'MET-2026-02',
      quantity: 95,
      unit_cost: 3.1,
      selling_price: 5.0,
      manufacture_date: addDaysToISTDate(todayIST, -100),
      expiry_date: addDaysToISTDate(todayIST, 300),
      supplier_id: 'e1000000-0000-0000-0000-000000000002',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -18), '12:00:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -18), '12:00:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -18), '12:00:00'),
    },
    // Atorvastatin: expiring soon (22 days) + healthy batch
    {
      id: 'b2000000-0000-0000-0000-000000000005',
      medicine_id: 'c1000000-0000-0000-0000-000000000004',
      batch_number: 'ATR-2025-12',
      quantity: 40,
      unit_cost: 8.5,
      selling_price: 12.0,
      manufacture_date: addDaysToISTDate(todayIST, -320),
      expiry_date: addDaysToISTDate(todayIST, 22),
      supplier_id: 'e1000000-0000-0000-0000-000000000001',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -40), '14:20:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -40), '14:20:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -40), '14:20:00'),
    },
    // Omeprazole: healthy + expired batch (expired excluded from usable stock)
    {
      id: 'b2000000-0000-0000-0000-000000000006',
      medicine_id: 'c1000000-0000-0000-0000-000000000005',
      batch_number: 'OMP-2026-03',
      quantity: 64,
      unit_cost: 4.0,
      selling_price: 6.5,
      manufacture_date: addDaysToISTDate(todayIST, -80),
      expiry_date: addDaysToISTDate(todayIST, 290),
      supplier_id: 'e1000000-0000-0000-0000-000000000002',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -15), '10:15:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -15), '10:15:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -15), '10:15:00'),
    },
    {
      id: 'b2000000-0000-0000-0000-000000000007',
      medicine_id: 'c1000000-0000-0000-0000-000000000005',
      batch_number: 'OMP-2024-09',
      quantity: 18,
      unit_cost: 3.8,
      selling_price: 6.0,
      manufacture_date: addDaysToISTDate(todayIST, -400),
      expiry_date: addDaysToISTDate(todayIST, -10),
      supplier_id: 'e1000000-0000-0000-0000-000000000002',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -58), '11:00:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -58), '11:00:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -58), '11:00:00'),
    },
    // Adrenaline: LOW STOCK (6 vials <= 10 threshold) + expiring soon (7 days)
    {
      id: 'b2000000-0000-0000-0000-000000000008',
      medicine_id: 'c1000000-0000-0000-0000-000000000006',
      batch_number: 'ADR-2026-01',
      quantity: 6,
      unit_cost: 42.0,
      selling_price: 65.0,
      manufacture_date: addDaysToISTDate(todayIST, -180),
      expiry_date: addDaysToISTDate(todayIST, 7),
      supplier_id: 'e1000000-0000-0000-0000-000000000003',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -25), '15:00:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -25), '15:00:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -2), '18:05:00'),
    },
    // Normal Saline: healthy stock
    {
      id: 'b2000000-0000-0000-0000-000000000009',
      medicine_id: 'c1000000-0000-0000-0000-000000000007',
      batch_number: 'NSL-2026-05',
      quantity: 85,
      unit_cost: 28.0,
      selling_price: 45.0,
      manufacture_date: addDaysToISTDate(todayIST, -60),
      expiry_date: addDaysToISTDate(todayIST, 420),
      supplier_id: 'e1000000-0000-0000-0000-000000000003',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -10), '11:40:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -10), '11:40:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -10), '11:40:00'),
    },
    // Paracetamol: healthy stock
    {
      id: 'b2000000-0000-0000-0000-000000000010',
      medicine_id: 'c1000000-0000-0000-0000-000000000008',
      batch_number: 'PCM-2026-07',
      quantity: 250,
      unit_cost: 1.5,
      selling_price: 2.5,
      manufacture_date: addDaysToISTDate(todayIST, -45),
      expiry_date: addDaysToISTDate(todayIST, 500),
      supplier_id: 'e1000000-0000-0000-0000-000000000001',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -8), '09:20:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -8), '09:20:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -8), '09:20:00'),
    },
    // Ciprofloxacin: OUT OF USABLE STOCK (only batch is expired -> usable_stock = 0)
    {
      id: 'b2000000-0000-0000-0000-000000000011',
      medicine_id: 'c1000000-0000-0000-0000-000000000009',
      batch_number: 'CIP-2024-06',
      quantity: 30,
      unit_cost: 7.0,
      selling_price: 11.0,
      manufacture_date: addDaysToISTDate(todayIST, -420),
      expiry_date: addDaysToISTDate(todayIST, -25),
      supplier_id: 'e1000000-0000-0000-0000-000000000001',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -55), '13:00:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -55), '13:00:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -55), '13:00:00'),
    },
    // Morphine: LOW STOCK (4 ampoules <= 10 threshold)
    {
      id: 'b2000000-0000-0000-0000-000000000012',
      medicine_id: 'c1000000-0000-0000-0000-000000000010',
      batch_number: 'MRP-2026-02',
      quantity: 4,
      unit_cost: 75.0,
      selling_price: 110.0,
      manufacture_date: addDaysToISTDate(todayIST, -70),
      expiry_date: addDaysToISTDate(todayIST, 210),
      supplier_id: 'e1000000-0000-0000-0000-000000000003',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -14), '16:00:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -14), '16:00:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -3), '11:45:00'),
    },
    // Ciplox 500mg: healthy stock (verified equivalent alternative for Ciprofloxacin 500mg)
    {
      id: 'b2000000-0000-0000-0000-000000000013',
      medicine_id: 'c1000000-0000-0000-0000-000000000012',
      batch_number: 'CPX-2026-01',
      quantity: 80,
      unit_cost: 6.8,
      selling_price: 10.5,
      manufacture_date: addDaysToISTDate(todayIST, -50),
      expiry_date: addDaysToISTDate(todayIST, 330),
      supplier_id: 'e1000000-0000-0000-0000-000000000002',
      received_at: toISTTimestamp(addDaysToISTDate(todayIST, -12), '10:30:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -12), '10:30:00'),
      updated_at: toISTTimestamp(addDaysToISTDate(todayIST, -12), '10:30:00'),
    },
  ]

  const transactions: StockTransaction[] = [
    {
      id: 't3000000-0000-0000-0000-000000000001',
      medicine_id: 'c1000000-0000-0000-0000-000000000001',
      batch_id: 'b2000000-0000-0000-0000-000000000001',
      transaction_type: 'IN',
      quantity: 120,
      reference_id: null,
      reference_type: 'supplier_receipt',
      performed_by: MOCK_PHARMACIST_USER_ID,
      notes: 'Initial stock receipt from Apex Pharma Distributors',
      transacted_at: toISTTimestamp(addDaysToISTDate(todayIST, -30), '10:00:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -30), '10:00:00'),
    },
    {
      id: 't3000000-0000-0000-0000-000000000002',
      medicine_id: 'c1000000-0000-0000-0000-000000000008',
      batch_id: 'b2000000-0000-0000-0000-000000000010',
      transaction_type: 'IN',
      quantity: 250,
      reference_id: null,
      reference_type: 'supplier_receipt',
      performed_by: MOCK_PHARMACIST_USER_ID,
      notes: 'Monthly analgesic replenishment',
      transacted_at: toISTTimestamp(addDaysToISTDate(todayIST, -8), '09:20:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -8), '09:20:00'),
    },
    {
      id: 't3000000-0000-0000-0000-000000000003',
      medicine_id: 'c1000000-0000-0000-0000-000000000001',
      batch_id: 'b2000000-0000-0000-0000-000000000002',
      transaction_type: 'OUT',
      quantity: -15,
      reference_id: null,
      reference_type: 'ward_issue',
      performed_by: MOCK_PHARMACIST_USER_ID,
      notes: 'Issued to General Ward A (FEFO batch priority)',
      transacted_at: toISTTimestamp(addDaysToISTDate(todayIST, -4), '16:10:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -4), '16:10:00'),
    },
    {
      id: 't3000000-0000-0000-0000-000000000004',
      medicine_id: 'c1000000-0000-0000-0000-000000000010',
      batch_id: 'b2000000-0000-0000-0000-000000000012',
      transaction_type: 'ADJUSTMENT',
      quantity: -1,
      reference_id: null,
      reference_type: 'cycle_count',
      performed_by: MOCK_PHARMACIST_USER_ID,
      notes: 'Damaged ampoule removed during narcotic register audit',
      transacted_at: toISTTimestamp(addDaysToISTDate(todayIST, -3), '11:45:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -3), '11:45:00'),
    },
    {
      id: 't3000000-0000-0000-0000-000000000005',
      medicine_id: 'c1000000-0000-0000-0000-000000000006',
      batch_id: 'b2000000-0000-0000-0000-000000000008',
      transaction_type: 'OUT',
      quantity: -4,
      reference_id: null,
      reference_type: 'emergency_ward',
      performed_by: MOCK_PHARMACIST_USER_ID,
      notes: 'Emergency tray restock for Ground Floor Block A',
      transacted_at: toISTTimestamp(addDaysToISTDate(todayIST, -2), '18:05:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -2), '18:05:00'),
    },
    {
      id: 't3000000-0000-0000-0000-000000000006',
      medicine_id: 'c1000000-0000-0000-0000-000000000005',
      batch_id: 'b2000000-0000-0000-0000-000000000007',
      transaction_type: 'EXPIRED',
      quantity: -2,
      reference_id: null,
      reference_type: 'expiry_audit',
      performed_by: MOCK_PHARMACIST_USER_ID,
      notes: 'Quarantined expired capsules flagged during routine check',
      transacted_at: toISTTimestamp(addDaysToISTDate(todayIST, -1), '10:30:00'),
      created_at: toISTTimestamp(addDaysToISTDate(todayIST, -1), '10:30:00'),
    },
  ]

  // ─── Preview-Only Verified Formulation Metadata ─────────────────────────────
  const formulationByMedicineId: Record<string, PreviewFormulationMetadata> = {
    'c1000000-0000-0000-0000-000000000001': {
      medicine_id: 'c1000000-0000-0000-0000-000000000001',
      active_ingredients: [{ ingredient: 'Amoxicillin', strength: '500mg' }],
      strength: '500mg',
      dosage_form: 'CAPSULE',
      administration_route: 'ORAL',
      release_mechanism: 'IMMEDIATE_RELEASE',
      dispensing_unit: 'capsules',
      is_verified: true,
    },
    'c1000000-0000-0000-0000-000000000002': {
      medicine_id: 'c1000000-0000-0000-0000-000000000002',
      active_ingredients: [{ ingredient: 'Ibuprofen', strength: '400mg' }],
      strength: '400mg',
      dosage_form: 'TABLET',
      administration_route: 'ORAL',
      release_mechanism: 'IMMEDIATE_RELEASE',
      dispensing_unit: 'tablets',
      is_verified: true,
    },
    'c1000000-0000-0000-0000-000000000006': {
      medicine_id: 'c1000000-0000-0000-0000-000000000006',
      active_ingredients: [{ ingredient: 'Epinephrine', strength: '1mg/mL' }],
      strength: '1mg/mL',
      dosage_form: 'INJECTION',
      administration_route: 'INTRAMUSCULAR',
      release_mechanism: 'IMMEDIATE_RELEASE',
      dispensing_unit: 'vials',
      is_verified: true,
    },
    'c1000000-0000-0000-0000-000000000008': {
      medicine_id: 'c1000000-0000-0000-0000-000000000008',
      active_ingredients: [{ ingredient: 'Acetaminophen', strength: '500mg' }],
      strength: '500mg',
      dosage_form: 'TABLET',
      administration_route: 'ORAL',
      release_mechanism: 'IMMEDIATE_RELEASE',
      dispensing_unit: 'tablets',
      is_verified: true,
    },
    'c1000000-0000-0000-0000-000000000009': {
      medicine_id: 'c1000000-0000-0000-0000-000000000009',
      active_ingredients: [{ ingredient: 'Ciprofloxacin', strength: '500mg' }],
      strength: '500mg',
      dosage_form: 'TABLET',
      administration_route: 'ORAL',
      release_mechanism: 'IMMEDIATE_RELEASE',
      dispensing_unit: 'tablets',
      is_verified: true,
    },
    'c1000000-0000-0000-0000-000000000012': {
      medicine_id: 'c1000000-0000-0000-0000-000000000012',
      active_ingredients: [{ ingredient: 'Ciprofloxacin', strength: '500mg' }],
      strength: '500mg',
      dosage_form: 'TABLET',
      administration_route: 'ORAL',
      release_mechanism: 'IMMEDIATE_RELEASE',
      dispensing_unit: 'tablets',
      is_verified: true,
    },
  }

  // ─── Fictional Prescriptions Covering All Required Scenarios ────────────────
  const rxReadyCreated = toISTTimestamp(todayIST, '09:15:00')
  const rxAltApprovedCreated = toISTTimestamp(todayIST, '10:05:00')
  const rxAltUnapprovedCreated = toISTTimestamp(todayIST, '10:40:00')
  const rxShortageNoAltCreated = toISTTimestamp(todayIST, '11:10:00')
  const rxDispensedCreated = toISTTimestamp(addDaysToISTDate(todayIST, -1), '14:20:00')
  const rxDispensedAt = toISTTimestamp(addDaysToISTDate(todayIST, -1), '14:55:00')
  const rxCancelledCreated = toISTTimestamp(addDaysToISTDate(todayIST, -2), '16:15:00')

  const prescriptions: MockPrescriptionRecord[] = [
    // 1. PENDING — All prescribed medicines available (multi-batch FEFO on Amoxicillin: 24 + 6 = 30)
    {
      summary: {
        prescription_id: 'a4000000-0000-0000-0000-000000000001',
        encounter_id: 'f5000000-0000-0000-0000-000000000001',
        encounter_type: 'OUTPATIENT',
        encounter_status: 'COMPLETED',
        encounter_started_at: rxReadyCreated,
        patient_id: '71000000-0000-0000-0000-000000000001',
        patient_name: 'Meera Iyer (Fictional)',
        patient_mrn: 'MRN-2026-0101',
        patient_gender: 'FEMALE',
        patient_date_of_birth: '1991-05-14',
        patient_allergies: 'Sulfa drugs',
        doctor_id: '81000000-0000-0000-0000-000000000001',
        doctor_name: 'Priya Nair',
        department_name: 'General Medicine',
        doctor_specialization: 'Internal Medicine',
        doctor_license_number: 'MCI-DL-44102',
        status: 'PENDING',
        notes: 'Complete full antibiotic course; review in 5 days.',
        dispensed_at: null,
        dispensed_by_name: null,
        item_count: 2,
        total_quantity: 50,
        created_at: rxReadyCreated,
        updated_at: rxReadyCreated,
      },
      items: [
        {
          item_id: 'a4100000-0000-0000-0000-000000000001',
          prescription_id: 'a4000000-0000-0000-0000-000000000001',
          medicine_id: 'c1000000-0000-0000-0000-000000000001',
          medicine_name: 'Amoxicillin 500mg',
          generic_name: 'Amoxicillin',
          brand: 'Amoxil',
          category: 'ANTIBIOTIC',
          form: 'CAPSULE',
          strength: '500mg',
          unit: 'capsules',
          requires_prescription: true,
          dosage: '500mg',
          frequency: 'Three times daily',
          duration_days: 10,
          quantity: 30,
          instructions: 'Take after meals with water.',
          created_at: rxReadyCreated,
        },
        {
          item_id: 'a4100000-0000-0000-0000-000000000002',
          prescription_id: 'a4000000-0000-0000-0000-000000000001',
          medicine_id: 'c1000000-0000-0000-0000-000000000008',
          medicine_name: 'Paracetamol 500mg',
          generic_name: 'Acetaminophen',
          brand: 'Calpol',
          category: 'ANALGESIC',
          form: 'TABLET',
          strength: '500mg',
          unit: 'tablets',
          requires_prescription: false,
          dosage: '500mg',
          frequency: 'Every 6 hours as needed',
          duration_days: 5,
          quantity: 20,
          instructions: 'Do not exceed 4 tablets in 24 hours.',
          created_at: rxReadyCreated,
        },
      ],
    },
    // 2. PENDING — Expired stock only (0 usable) + verified alternative available + PRE-AUTHORIZED preview approval
    {
      summary: {
        prescription_id: 'a4000000-0000-0000-0000-000000000002',
        encounter_id: 'f5000000-0000-0000-0000-000000000002',
        encounter_type: 'OUTPATIENT',
        encounter_status: 'COMPLETED',
        encounter_started_at: rxAltApprovedCreated,
        patient_id: '71000000-0000-0000-0000-000000000002',
        patient_name: 'Rohan Deshmukh (Fictional)',
        patient_mrn: 'MRN-2026-0102',
        patient_gender: 'MALE',
        patient_date_of_birth: '1984-11-22',
        patient_allergies: null,
        doctor_id: '81000000-0000-0000-0000-000000000001',
        doctor_name: 'Priya Nair',
        department_name: 'General Medicine',
        doctor_specialization: 'Internal Medicine',
        doctor_license_number: 'MCI-DL-44102',
        status: 'PENDING',
        notes: 'UTI protocol; generic brand equivalent pre-authorized if Cipro unavailable.',
        dispensed_at: null,
        dispensed_by_name: null,
        item_count: 1,
        total_quantity: 14,
        created_at: rxAltApprovedCreated,
        updated_at: rxAltApprovedCreated,
      },
      items: [
        {
          item_id: 'a4100000-0000-0000-0000-000000000003',
          prescription_id: 'a4000000-0000-0000-0000-000000000002',
          medicine_id: 'c1000000-0000-0000-0000-000000000009',
          medicine_name: 'Ciprofloxacin 500mg',
          generic_name: 'Ciprofloxacin',
          brand: 'Cipro',
          category: 'ANTIBIOTIC',
          form: 'TABLET',
          strength: '500mg',
          unit: 'tablets',
          requires_prescription: true,
          dosage: '500mg',
          frequency: 'Twice daily',
          duration_days: 7,
          quantity: 14,
          instructions: 'Take 2 hours apart from dairy or antacids.',
          created_at: rxAltApprovedCreated,
        },
      ],
    },
    // 3. PENDING — Unavailable medicine + verified alternative available, but NO prescriber approval
    {
      summary: {
        prescription_id: 'a4000000-0000-0000-0000-000000000003',
        encounter_id: 'f5000000-0000-0000-0000-000000000003',
        encounter_type: 'OUTPATIENT',
        encounter_status: 'OPEN',
        encounter_started_at: rxAltUnapprovedCreated,
        patient_id: '71000000-0000-0000-0000-000000000003',
        patient_name: 'Ananya Kulkarni (Fictional)',
        patient_mrn: 'MRN-2026-0103',
        patient_gender: 'FEMALE',
        patient_date_of_birth: '1997-02-08',
        patient_allergies: 'Penicillin',
        doctor_id: '81000000-0000-0000-0000-000000000002',
        doctor_name: 'Vikram Menon',
        department_name: 'Emergency Medicine',
        doctor_specialization: 'Emergency Medicine',
        doctor_license_number: 'MCI-MH-88310',
        status: 'PENDING',
        notes: 'Contact prescribing doctor before any brand substitution.',
        dispensed_at: null,
        dispensed_by_name: null,
        item_count: 1,
        total_quantity: 10,
        created_at: rxAltUnapprovedCreated,
        updated_at: rxAltUnapprovedCreated,
      },
      items: [
        {
          item_id: 'a4100000-0000-0000-0000-000000000004',
          prescription_id: 'a4000000-0000-0000-0000-000000000003',
          medicine_id: 'c1000000-0000-0000-0000-000000000009',
          medicine_name: 'Ciprofloxacin 500mg',
          generic_name: 'Ciprofloxacin',
          brand: 'Cipro',
          category: 'ANTIBIOTIC',
          form: 'TABLET',
          strength: '500mg',
          unit: 'tablets',
          requires_prescription: true,
          dosage: '500mg',
          frequency: 'Twice daily',
          duration_days: 5,
          quantity: 10,
          instructions: 'Take with a full glass of water.',
          created_at: rxAltUnapprovedCreated,
        },
      ],
    },
    // 4. PENDING — Insufficient stock (Adrenaline: need 10, usable 6) + NO eligible alternative -> EMF escalation
    {
      summary: {
        prescription_id: 'a4000000-0000-0000-0000-000000000004',
        encounter_id: 'f5000000-0000-0000-0000-000000000004',
        encounter_type: 'EMERGENCY',
        encounter_status: 'OPEN',
        encounter_started_at: rxShortageNoAltCreated,
        patient_id: '71000000-0000-0000-0000-000000000004',
        patient_name: 'Suresh Nair (Fictional)',
        patient_mrn: 'MRN-2026-0104',
        patient_gender: 'MALE',
        patient_date_of_birth: '1968-09-30',
        patient_allergies: 'Latex',
        doctor_id: '81000000-0000-0000-0000-000000000002',
        doctor_name: 'Vikram Menon',
        department_name: 'Emergency Medicine',
        doctor_specialization: 'Emergency Medicine',
        doctor_license_number: 'MCI-MH-88310',
        status: 'PENDING',
        notes: 'Urgent anaphylaxis protocol standby supply for Emergency Ward.',
        dispensed_at: null,
        dispensed_by_name: null,
        item_count: 1,
        total_quantity: 10,
        created_at: rxShortageNoAltCreated,
        updated_at: rxShortageNoAltCreated,
      },
      items: [
        {
          item_id: 'a4100000-0000-0000-0000-000000000005',
          prescription_id: 'a4000000-0000-0000-0000-000000000004',
          medicine_id: 'c1000000-0000-0000-0000-000000000006',
          medicine_name: 'Adrenaline 1mg/mL',
          generic_name: 'Epinephrine',
          brand: 'EpiPen',
          category: 'EMERGENCY',
          form: 'INJECTION',
          strength: '1mg/mL',
          unit: 'vials',
          requires_prescription: true,
          dosage: '0.5mg IM',
          frequency: 'STAT / as directed',
          duration_days: 1,
          quantity: 10,
          instructions: 'Administer intramuscularly under clinical supervision.',
          created_at: rxShortageNoAltCreated,
        },
      ],
    },
    // 5. DISPENSED — Already dispensed prescription (prevents duplicate dispensing)
    {
      summary: {
        prescription_id: 'a4000000-0000-0000-0000-000000000005',
        encounter_id: 'f5000000-0000-0000-0000-000000000005',
        encounter_type: 'OUTPATIENT',
        encounter_status: 'COMPLETED',
        encounter_started_at: rxDispensedCreated,
        patient_id: '71000000-0000-0000-0000-000000000005',
        patient_name: 'Kavya Sharma (Fictional)',
        patient_mrn: 'MRN-2026-0105',
        patient_gender: 'FEMALE',
        patient_date_of_birth: '1994-07-19',
        patient_allergies: null,
        doctor_id: '81000000-0000-0000-0000-000000000001',
        doctor_name: 'Priya Nair',
        department_name: 'Orthopedics',
        doctor_specialization: 'Internal Medicine',
        doctor_license_number: 'MCI-DL-44102',
        status: 'DISPENSED',
        notes: 'Post-sprain anti-inflammatory relief.',
        dispensed_at: rxDispensedAt,
        dispensed_by_name: MOCK_PHARMACIST_NAME,
        item_count: 1,
        total_quantity: 15,
        created_at: rxDispensedCreated,
        updated_at: rxDispensedAt,
      },
      items: [
        {
          item_id: 'a4100000-0000-0000-0000-000000000006',
          prescription_id: 'a4000000-0000-0000-0000-000000000005',
          medicine_id: 'c1000000-0000-0000-0000-000000000002',
          medicine_name: 'Ibuprofen 400mg',
          generic_name: 'Ibuprofen',
          brand: 'Brufen',
          category: 'ANALGESIC',
          form: 'TABLET',
          strength: '400mg',
          unit: 'tablets',
          requires_prescription: false,
          dosage: '400mg',
          frequency: 'Three times daily',
          duration_days: 5,
          quantity: 15,
          instructions: 'Take immediately after food.',
          created_at: rxDispensedCreated,
        },
      ],
    },
    // 6. CANCELLED — Cancelled prescription
    {
      summary: {
        prescription_id: 'a4000000-0000-0000-0000-000000000006',
        encounter_id: 'f5000000-0000-0000-0000-000000000006',
        encounter_type: 'OUTPATIENT',
        encounter_status: 'CANCELLED',
        encounter_started_at: rxCancelledCreated,
        patient_id: '71000000-0000-0000-0000-000000000001',
        patient_name: 'Meera Iyer (Fictional)',
        patient_mrn: 'MRN-2026-0101',
        patient_gender: 'FEMALE',
        patient_date_of_birth: '1991-05-14',
        patient_allergies: 'Sulfa drugs',
        doctor_id: '81000000-0000-0000-0000-000000000001',
        doctor_name: 'Priya Nair',
        department_name: 'General Medicine',
        doctor_specialization: 'Internal Medicine',
        doctor_license_number: 'MCI-DL-44102',
        status: 'CANCELLED',
        notes: 'Cancelled prior to dispensing after dose adjustment.',
        dispensed_at: null,
        dispensed_by_name: null,
        item_count: 1,
        total_quantity: 30,
        created_at: rxCancelledCreated,
        updated_at: rxCancelledCreated,
      },
      items: [
        {
          item_id: 'a4100000-0000-0000-0000-000000000007',
          prescription_id: 'a4000000-0000-0000-0000-000000000006',
          medicine_id: 'c1000000-0000-0000-0000-000000000003',
          medicine_name: 'Metformin 500mg',
          generic_name: 'Metformin HCl',
          brand: 'Glucophage',
          category: 'ANTIDIABETIC',
          form: 'TABLET',
          strength: '500mg',
          unit: 'tablets',
          requires_prescription: true,
          dosage: '500mg',
          frequency: 'Twice daily',
          duration_days: 15,
          quantity: 30,
          instructions: 'Take with morning and evening meals.',
          created_at: rxCancelledCreated,
        },
      ],
    },
  ]

  // Explicitly fictional, pre-authorized preview prescriber approval for RX-0002 only
  const previewApprovals: PreviewPrescriberApprovalRecord[] = [
    {
      approval_reference: 'PREVIEW-APPR-2026-001',
      prescriber_name: 'Dr. Priya Nair (Fictional Pre-Authorization)',
      approved_for_prescription_id: 'a4000000-0000-0000-0000-000000000002',
      approved_for_item_id: 'a4100000-0000-0000-0000-000000000003',
      original_medicine_id: 'c1000000-0000-0000-0000-000000000009',
      approved_alternative_medicine_id: 'c1000000-0000-0000-0000-000000000012',
      status: 'PRE_AUTHORIZED_PREVIEW',
      authorized_at: rxAltApprovedCreated,
      notes:
        'Preview-only simulated prescriber pre-authorization for verified Ciprofloxacin 500mg immediate-release oral tablet equivalent (Ciplox 500mg).',
    },
  ]

  const billingHandoffs: Record<string, DispensingBillingHandoff> = {
    'a4000000-0000-0000-0000-000000000005': {
      source_reference: 'DISPENSE:a4000000-0000-0000-0000-000000000005',
      prescription_id: 'a4000000-0000-0000-0000-000000000005',
      patient_id: '71000000-0000-0000-0000-000000000005',
      patient_name: 'Kavya Sharma (Fictional)',
      patient_mrn: 'MRN-2026-0105',
      dispensed_at: rxDispensedAt,
      dispensed_by: MOCK_PHARMACIST_USER_ID,
      dispensed_by_name: MOCK_PHARMACIST_NAME,
      items: [
        {
          source_line_reference:
            'DISPENSE:a4000000-0000-0000-0000-000000000005:a4100000-0000-0000-0000-000000000006:b2000000-0000-0000-0000-000000000003',
          prescription_item_id: 'a4100000-0000-0000-0000-000000000006',
          original_medicine_id: 'c1000000-0000-0000-0000-000000000002',
          actual_dispensed_medicine_id: 'c1000000-0000-0000-0000-000000000002',
          actual_dispensed_medicine_name: 'Ibuprofen 400mg',
          is_substituted: false,
          batch_id: 'b2000000-0000-0000-0000-000000000003',
          batch_number: 'IBU-2026-04',
          quantity: 15,
          unit_selling_price: 4.5,
          line_total: 67.5,
        },
      ],
      estimated_total: 67.5,
    },
  }

  const emfPendingCreated = toISTTimestamp(todayIST, '09:45:00')
  const emfFulfilledCreated = toISTTimestamp(addDaysToISTDate(todayIST, -5), '11:00:00')
  const emfFulfilledAt = toISTTimestamp(addDaysToISTDate(todayIST, -4), '15:20:00')

  const emergencyRequests: EmergencyRequest[] = [
    {
      id: '61000000-0000-0000-0000-000000000001',
      requested_by: MOCK_PHARMACIST_USER_ID,
      medicine_id: 'c1000000-0000-0000-0000-000000000010',
      quantity_needed: 15,
      quantity_fulfilled: 0,
      priority: 'CRITICAL',
      status: 'PENDING',
      reason: 'Cardiac ICU low narcotic reserve (4 ampoules remaining); urgent restock required.',
      needed_by: toISTTimestamp(addDaysToISTDate(todayIST, 1), '12:00:00'),
      created_at: emfPendingCreated,
      updated_at: emfPendingCreated,
    },
    {
      id: '61000000-0000-0000-0000-000000000002',
      requested_by: MOCK_PHARMACIST_USER_ID,
      medicine_id: 'c1000000-0000-0000-0000-000000000007',
      quantity_needed: 40,
      quantity_fulfilled: 40,
      priority: 'HIGH',
      status: 'FULFILLED',
      reason: 'Emergency ward IV fluid surge replenishment.',
      needed_by: emfFulfilledAt,
      created_at: emfFulfilledCreated,
      updated_at: emfFulfilledAt,
    },
  ]

  const emergencyRequestMeta: Record<string, MockEmergencyRequestMeta> = {
    '61000000-0000-0000-0000-000000000001': {
      linked_prescription_id: null,
      linked_prescription_item_id: null,
      selected_supplier_id: null,
      procurement_reference: null,
    },
    '61000000-0000-0000-0000-000000000002': {
      linked_prescription_id: null,
      linked_prescription_item_id: null,
      selected_supplier_id: 'e1000000-0000-0000-0000-000000000003',
      procurement_reference: 'PO-EMF-2026-0098',
    },
  }

  const emergencyEvents: MockEmergencyEventRecord[] = [
    {
      id: '62000000-0000-0000-0000-000000000001',
      request_id: '61000000-0000-0000-0000-000000000001',
      supplier_id: null,
      event_type: 'CREATED',
      quantity: 15,
      notes: 'Emergency request opened for Cardiac ICU narcotic reserve replenishment.',
      performed_by: MOCK_PHARMACIST_USER_ID,
      created_at: emfPendingCreated,
      previous_status: null,
      new_status: 'PENDING',
      procurement_reference: null,
    },
    {
      id: '62000000-0000-0000-0000-000000000002',
      request_id: '61000000-0000-0000-0000-000000000002',
      supplier_id: null,
      event_type: 'CREATED',
      quantity: 40,
      notes: 'Emergency IV fluid request created.',
      performed_by: MOCK_PHARMACIST_USER_ID,
      created_at: emfFulfilledCreated,
      previous_status: null,
      new_status: 'PENDING',
      procurement_reference: null,
    },
    {
      id: '62000000-0000-0000-0000-000000000003',
      request_id: '61000000-0000-0000-0000-000000000002',
      supplier_id: 'e1000000-0000-0000-0000-000000000003',
      event_type: 'RECEIVED',
      quantity: 40,
      notes: 'Received 40 bags from HealthBridge Logistics and logged into inventory.',
      performed_by: MOCK_PHARMACIST_USER_ID,
      created_at: emfFulfilledAt,
      previous_status: 'ACCEPTED',
      new_status: 'FULFILLED',
      procurement_reference: 'PO-EMF-2026-0098',
    },
  ]

  // Preview-only operational packing state + optional attendant metadata
  const prescriptionPacking: Record<string, MockPrescriptionPackingState> = {
    'a4000000-0000-0000-0000-000000000001': {
      packing_status: 'NEW_PRESCRIPTION',
      packed_by_id: null,
      packed_by_name: null,
      packing_started_at: null,
      packing_completed_at: null,
      attendant_name: 'Karthik Iyer (Spouse · Preview)',
    },
    'a4000000-0000-0000-0000-000000000002': {
      packing_status: 'NEW_PRESCRIPTION',
      packed_by_id: null,
      packed_by_name: null,
      packing_started_at: null,
      packing_completed_at: null,
      attendant_name: null,
    },
    'a4000000-0000-0000-0000-000000000003': {
      packing_status: 'NEW_PRESCRIPTION',
      packed_by_id: null,
      packed_by_name: null,
      packing_started_at: null,
      packing_completed_at: null,
      attendant_name: 'Sneha Kulkarni (Mother · Preview)',
    },
    'a4000000-0000-0000-0000-000000000004': {
      packing_status: 'NEW_PRESCRIPTION',
      packed_by_id: null,
      packed_by_name: null,
      packing_started_at: null,
      packing_completed_at: null,
      attendant_name: 'Deepak Nair (Son · Preview)',
    },
    'a4000000-0000-0000-0000-000000000005': {
      packing_status: 'DISPENSED',
      packed_by_id: MOCK_PHARMACIST_USER_ID,
      packed_by_name: MOCK_PHARMACIST_NAME,
      packing_started_at: rxDispensedCreated,
      packing_completed_at: rxDispensedAt,
      attendant_name: null,
    },
    'a4000000-0000-0000-0000-000000000006': {
      packing_status: 'NEW_PRESCRIPTION',
      packed_by_id: null,
      packed_by_name: null,
      packing_started_at: null,
      packing_completed_at: null,
      attendant_name: null,
    },
  }

  // Fictional preview-only prescription notifications (deduped by dedupe_key)
  const prescriptionNotifications: PreviewPrescriptionNotification[] = [
    {
      id: '77000000-0000-0000-0000-000000000001',
      prescription_id: 'a4000000-0000-0000-0000-000000000004',
      dedupe_key: 'RX_NEW:a4000000-0000-0000-0000-000000000004',
      title: 'Urgent Emergency Prescription — RX-A4000000 (Suresh Nair)',
      body: 'Dr. Vikram Menon (Emergency Medicine) prescribed Adrenaline 1mg/mL (10 vials). Stock shortage detected.',
      type: 'ALERT',
      is_read: false,
      created_at: rxShortageNoAltCreated,
    },
    {
      id: '77000000-0000-0000-0000-000000000002',
      prescription_id: 'a4000000-0000-0000-0000-000000000003',
      dedupe_key: 'RX_NEW:a4000000-0000-0000-0000-000000000003',
      title: 'New Prescription — Ananya Kulkarni (MRN-2026-0103)',
      body: 'Dr. Vikram Menon prescribed Ciprofloxacin 500mg (10 tablets). Review stock and approval requirements.',
      type: 'WARNING',
      is_read: false,
      created_at: rxAltUnapprovedCreated,
    },
    {
      id: '77000000-0000-0000-0000-000000000003',
      prescription_id: 'a4000000-0000-0000-0000-000000000002',
      dedupe_key: 'RX_NEW:a4000000-0000-0000-0000-000000000002',
      title: 'New Prescription — Rohan Deshmukh (MRN-2026-0102)',
      body: 'Dr. Priya Nair prescribed Ciprofloxacin 500mg (14 tablets). Pre-authorized preview alternative available.',
      type: 'INFO',
      is_read: false,
      created_at: rxAltApprovedCreated,
    },
    {
      id: '77000000-0000-0000-0000-000000000004',
      prescription_id: 'a4000000-0000-0000-0000-000000000001',
      dedupe_key: 'RX_NEW:a4000000-0000-0000-0000-000000000001',
      title: 'New Prescription Ready — Meera Iyer (MRN-2026-0101)',
      body: 'Dr. Priya Nair (General Medicine) issued 2 medicines (50 units). Full FEFO stock ready for packing.',
      type: 'SUCCESS',
      is_read: false,
      created_at: rxReadyCreated,
    },
  ]

  const partnerStores = enrichAndSortPartnerStores(
    createInitialPartnerMedicalStores(),
    FICTIONAL_HOSPITAL_LOCATION
  )

  return {
    medicines,
    batches,
    transactions,
    suppliers,
    supplierListings,
    emergencyRequests,
    emergencyRequestMeta,
    emergencyEvents,
    partnerStores,
    emergencyHoppingMeta: {},
    previewPickupNotifications: [],
    actorNames: {
      [MOCK_PHARMACIST_USER_ID]: MOCK_PHARMACIST_NAME,
    },
    formulationByMedicineId,
    prescriptions,
    prescriptionPacking,
    prescriptionNotifications,
    previewApprovals,
    substitutionAudits: [],
    billingHandoffs,
  }
}
