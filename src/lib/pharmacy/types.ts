import type {
  InventoryBatch,
  Medicine,
  StockTransaction,
  StockTransactionType,
  Supplier,
} from '@/types/database'

// ─── Domain Status Types ──────────────────────────────────────────────────────

export type ExpiryStatus = 'HEALTHY' | 'EXPIRING_SOON' | 'EXPIRED'

export type StockLevelStatus = 'OUT_OF_STOCK' | 'LOW_STOCK' | 'IN_STOCK'

export type PharmacyDataSourceMode = 'mock' | 'supabase'

// ─── Actor & Error Types ──────────────────────────────────────────────────────

export type PharmacyActorContext = {
  userId: string
  fullName: string
}

export type PharmacyRepositoryErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INSUFFICIENT_STOCK'
  | 'EXPIRED_BATCH'
  | 'INACTIVE_MEDICINE'
  | 'MOCK_MODE_DISABLED'
  | 'NOT_IMPLEMENTED'

export class PharmacyRepositoryError extends Error {
  readonly code: PharmacyRepositoryErrorCode

  constructor(code: PharmacyRepositoryErrorCode, message: string) {
    super(message)
    this.name = 'PharmacyRepositoryError'
    this.code = code
  }
}

// ─── Enriched View Models (Aligned With DB Tables) ────────────────────────────

export type MedicineWithStockSummary = Medicine & {
  /** Sum of quantities across non-expired batches only. */
  usable_stock: number
  /** Sum of quantities across expired batches (excluded from usable_stock). */
  expired_stock: number
  total_batch_count: number
  active_batch_count: number
  expiring_soon_batch_count: number
  expired_batch_count: number
  nearest_expiry_date: string | null
  stock_status: StockLevelStatus
  is_low_stock: boolean
}

export type InventoryBatchWithDetails = InventoryBatch & {
  medicine_name: string
  medicine_generic_name: string | null
  medicine_form: string
  medicine_strength: string | null
  medicine_unit: string
  medicine_is_active: boolean
  supplier_name: string | null
  expiry_status: ExpiryStatus
  days_until_expiry: number
  is_usable: boolean
}

export type StockTransactionWithDetails = StockTransaction & {
  medicine_name: string
  medicine_unit: string
  batch_number: string | null
  performed_by_name: string
}

export type PharmacySupplierOption = Pick<
  Supplier,
  'id' | 'name' | 'is_active'
>

export type PharmacyInventorySummary = {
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
  /** Temporary preview-only threshold (medicines table has no reorder_level column yet). */
  low_stock_threshold: number
}

// ─── Query Filters ────────────────────────────────────────────────────────────

export type MedicineListFilters = {
  search?: string
  category?: string
  form?: string
  isActive?: boolean | 'all'
  stockStatus?: StockLevelStatus | 'all'
}

export type BatchListFilters = {
  search?: string
  medicineId?: string
  supplierId?: string
  expiryStatus?: ExpiryStatus | 'all'
  stockAvailability?: 'all' | 'in_stock' | 'empty'
  includeEmpty?: boolean
}

export type StockTransactionFilters = {
  search?: string
  medicineId?: string
  batchId?: string
  transactionType?: StockTransactionType | 'all'
  date?: string
  limit?: number
}

// ─── Mutation Inputs ──────────────────────────────────────────────────────────

export type CreateMedicineInput = {
  name: string
  generic_name?: string | null
  brand?: string | null
  category: string
  form: string
  strength?: string | null
  unit?: string
  requires_prescription?: boolean
}

export type UpdateMedicineInput = CreateMedicineInput & {
  id: string
  is_active?: boolean
}

export type ToggleMedicineStatusInput = {
  id: string
  is_active: boolean
}

export type ReceiveStockInput = {
  medicine_id: string
  batch_number: string
  quantity: number
  unit_cost: number
  selling_price: number
  manufacture_date?: string | null
  expiry_date: string
  supplier_id?: string | null
  notes?: string | null
  idempotency_key?: string
}

export type AdjustStockInput = {
  medicine_id: string
  batch_id: string
  transaction_type: StockTransactionType
  quantity: number
  notes: string
  reference_id?: string | null
  reference_type?: string | null
  idempotency_key?: string
}

export type StockMutationResult = {
  batch: InventoryBatchWithDetails
  transaction: StockTransactionWithDetails
}
