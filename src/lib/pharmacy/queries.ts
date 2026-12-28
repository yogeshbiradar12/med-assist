import 'server-only'

import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { createClient } from '@/lib/supabase/server'
import {
  getPharmacyRepository,
  isPharmacyMockModeEnabled,
} from './repository'
import type {
  EmergencyRequestStatus,
  PrescriptionStatus,
} from '@/types/database'
import type {
  DispensingPrescriptionDetail,
  DispensingPrescriptionQueueItem,
  DispensingQueueSummary,
  PreviewPrescriptionNotification,
} from './dispensing-types'
import type {
  EmergencyFulfillmentMode,
  PartnerStoreSimulatorOverview,
  PreviewEquipmentCatalogItem,
} from './emf-hopping-types'
import { PREVIEW_EQUIPMENT_CATALOG } from './emf-hopping-data'
import type {
  EmergencyPriority,
  EmergencyQueueSummary,
  EmergencyRequestDetail,
  EmergencyRequestQueueItem,
  SupplierSummary,
  SupplierWithCatalog,
} from './emf-types'
import {
  PharmacyRepositoryError,
  type InventoryBatchWithDetails,
  type MedicineListFilters,
  type MedicineWithStockSummary,
  type PharmacyDataSourceMode,
  type PharmacyInventorySummary,
  type PharmacySupplierOption,
  type StockLevelStatus,
  type StockTransactionWithDetails,
} from './types'
import {
  addDaysToISTDate,
  getTodayISTDate,
  MEDICINE_CATEGORIES,
  MEDICINE_FORMS,
} from './utils'

// ─── Query Result Types ───────────────────────────────────────────────────────

export type NormalizedCatalogFilters = {
  search: string
  category: string
  form: string
  active: 'all' | 'active' | 'inactive'
  stock: 'all' | StockLevelStatus
}

export type MedicineCatalogPageResult =
  | {
      status: 'ready'
      mode: PharmacyDataSourceMode
      medicines: MedicineWithStockSummary[]
      allMedicines: MedicineWithStockSummary[]
      batches: InventoryBatchWithDetails[]
      transactions: StockTransactionWithDetails[]
      suppliers: PharmacySupplierOption[]
      summary: PharmacyInventorySummary
      filters: NormalizedCatalogFilters
    }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
      filters: NormalizedCatalogFilters
    }
  | {
      status: 'error'
      message: string
      filters: NormalizedCatalogFilters
    }

// ─── Filter Normalization ─────────────────────────────────────────────────────

const VALID_STOCK_FILTERS = new Set<StockLevelStatus>([
  'IN_STOCK',
  'LOW_STOCK',
  'OUT_OF_STOCK',
])

const VALID_CATEGORIES = new Set<string>(MEDICINE_CATEGORIES)
const VALID_FORMS = new Set<string>(MEDICINE_FORMS)

export function normalizeCatalogFilters(raw: {
  q?: string
  category?: string
  form?: string
  active?: string
  stock?: string
}): NormalizedCatalogFilters {
  const search = typeof raw.q === 'string' ? raw.q.trim().slice(0, 100) : ''

  const rawCategory =
    typeof raw.category === 'string' ? raw.category.trim().toUpperCase() : ''
  const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : ''

  const rawForm =
    typeof raw.form === 'string' ? raw.form.trim().toUpperCase() : ''
  const form = VALID_FORMS.has(rawForm) ? rawForm : ''

  const rawActive =
    typeof raw.active === 'string' ? raw.active.trim().toLowerCase() : ''
  const active: NormalizedCatalogFilters['active'] =
    rawActive === 'active' || rawActive === 'inactive' ? rawActive : 'all'

  const rawStock =
    typeof raw.stock === 'string' ? raw.stock.trim().toUpperCase() : ''
  const stock: NormalizedCatalogFilters['stock'] = VALID_STOCK_FILTERS.has(
    rawStock as StockLevelStatus
  )
    ? (rawStock as StockLevelStatus)
    : 'all'

  return { search, category, form, active, stock }
}

// ─── Authorized Medicine Catalog Query ────────────────────────────────────────

export async function getMedicineCatalogPageData(rawFilters: {
  q?: string
  category?: string
  form?: string
  active?: string
  stock?: string
}): Promise<MedicineCatalogPageResult> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canDispense.includes(user.profile.role)) {
    throw new Error('Pharmacy inventory access denied.')
  }

  const filters = normalizeCatalogFilters(rawFilters)
  const repoFilters: MedicineListFilters = {
    search: filters.search || undefined,
    category: filters.category || undefined,
    form: filters.form || undefined,
    isActive:
      filters.active === 'all' ? 'all' : filters.active === 'active',
    stockStatus: filters.stock,
  }

  try {
    // Actor ID is derived strictly from the server-verified session.
    const repo = getPharmacyRepository(user.id)
    const [medicines, allMedicines, batches, transactions, suppliers, summary] =
      await Promise.all([
        repo.listMedicines(repoFilters),
        repo.listMedicines(),
        repo.listBatches(),
        repo.listStockTransactions({ limit: 300 }),
        repo.listActiveSuppliers(),
        repo.getInventorySummary(),
      ])

    return {
      status: 'ready',
      mode: repo.mode,
      medicines,
      allMedicines,
      batches,
      transactions,
      suppliers,
      summary,
      filters,
    }
  } catch (err) {
    if (
      err instanceof PharmacyRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
        filters,
      }
    }

    console.error('Pharmacy medicine catalog lookup failed:', {
      name: err instanceof Error ? err.name : 'UnknownError',
    })

    return {
      status: 'error',
      message:
        'Unable to load the medicine catalog right now. Please refresh and try again.',
      filters,
    }
  }
}

// ─── Pharmacist Dashboard Query ───────────────────────────────────────────────

export type PharmacistDashboardAlerts = {
  lowStockMedicines: MedicineWithStockSummary[]
  outOfStockMedicines: MedicineWithStockSummary[]
  expiringSoonBatches: InventoryBatchWithDetails[]
  expiredBatches: InventoryBatchWithDetails[]
}

export type PharmacistDashboardData =
  | {
      mode: 'mock'
      summary: PharmacyInventorySummary
      dispensingSummary: DispensingQueueSummary
      supplierSummary: SupplierSummary
      emergencySummary: EmergencyQueueSummary
      incomingPrescriptions: DispensingPrescriptionQueueItem[]
      notifications: PreviewPrescriptionNotification[]
      alerts: PharmacistDashboardAlerts
      recentTransactions: StockTransactionWithDetails[]
    }
  | {
      mode: 'live'
      summary: PharmacyInventorySummary | null
      dispensingSummary: DispensingQueueSummary | null
      supplierSummary: SupplierSummary | null
      incomingPrescriptions: DispensingPrescriptionQueueItem[]
      notifications: PreviewPrescriptionNotification[]
      alerts: PharmacistDashboardAlerts
      recentTransactions: StockTransactionWithDetails[]
      stats: {
        pendingPrescriptions: number | null
        pendingEmergency: number | null
        medicineCount: number | null
        expiringBatches: number | null
        hasQueryError: boolean
      }
      isDevelopment: boolean
    }

export async function getPharmacistDashboardData(): Promise<PharmacistDashboardData> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canDispense.includes(user.profile.role)) {
    throw new Error('Pharmacist dashboard access denied.')
  }

  // Explicit development-only mock mode: use the exact same per-actor repository
  // as /dashboard/pharmacist/inventory and never mix real patient/Rx counts.
  if (isPharmacyMockModeEnabled()) {
    const repo = getPharmacyRepository(user.id)
    const [
      summary,
      dispensingSummary,
      supplierSummary,
      emergencySummary,
      incomingPrescriptions,
      notifications,
      lowStockMedicines,
      outOfStockMedicines,
      expiringSoonBatches,
      expiredBatches,
      recentTransactions,
    ] = await Promise.all([
      repo.getInventorySummary(),
      repo.getDispensingQueueSummary(),
      repo.getSupplierSummary(),
      repo.getEmergencyQueueSummary(),
      repo.listDispensingPrescriptions({ status: 'PENDING' }),
      repo.listPrescriptionNotifications(),
      repo.listMedicines({ isActive: true, stockStatus: 'LOW_STOCK' }),
      repo.listMedicines({ isActive: true, stockStatus: 'OUT_OF_STOCK' }),
      repo.listBatches({
        expiryStatus: 'EXPIRING_SOON',
        stockAvailability: 'in_stock',
      }),
      repo.listBatches({
        expiryStatus: 'EXPIRED',
        stockAvailability: 'in_stock',
      }),
      repo.listStockTransactions({ limit: 5 }),
    ])

    return {
      mode: 'mock',
      summary,
      dispensingSummary,
      supplierSummary,
      emergencySummary,
      incomingPrescriptions,
      notifications,
      alerts: {
        lowStockMedicines,
        outOfStockMedicines,
        expiringSoonBatches,
        expiredBatches,
      },
      recentTransactions,
    }
  }

  // Live mode (or production): connect Migration 030 live inventory & supplier
  // RPCs alongside safe read-only prescription/emergency counts.
  // Never silently fall back to mock data.
  const supabase = await createClient()
  const repo = getPharmacyRepository(user.id)
  const today = getTodayISTDate()
  const expiryLimit = addDaysToISTDate(today, 30)

  const [
    prescriptions,
    emergency,
    medicines,
    batches,
    summaryRes,
    dispensingSummaryRes,
    supplierRes,
    incomingRxRes,
    notificationsRes,
    lowStockRes,
    outOfStockRes,
    expiringSoonRes,
    expiredRes,
    recentTxnsRes,
  ] = await Promise.all([
    supabase
      .from('prescriptions')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'PENDING'),

    supabase
      .from('emergency_requests')
      .select('*', { count: 'exact', head: true })
      .in('status', ['PENDING', 'ACCEPTED']),

    supabase
      .from('medicines')
      .select('*', { count: 'exact', head: true })
      .eq('is_active', true),

    supabase
      .from('inventory_batches')
      .select('*', { count: 'exact', head: true })
      .gte('expiry_date', today)
      .lte('expiry_date', expiryLimit),

    repo.getInventorySummary().catch(() => null),
    repo.getDispensingQueueSummary().catch(() => null),
    repo.getSupplierSummary().catch(() => null),
    repo
      .listDispensingPrescriptions({ status: 'PENDING' })
      .catch(() => [] as DispensingPrescriptionQueueItem[]),
    repo
      .listPrescriptionNotifications()
      .catch(() => [] as PreviewPrescriptionNotification[]),
    repo
      .listMedicines({ isActive: true, stockStatus: 'LOW_STOCK' })
      .catch(() => [] as MedicineWithStockSummary[]),
    repo
      .listMedicines({ isActive: true, stockStatus: 'OUT_OF_STOCK' })
      .catch(() => [] as MedicineWithStockSummary[]),
    repo
      .listBatches({
        expiryStatus: 'EXPIRING_SOON',
        stockAvailability: 'in_stock',
      })
      .catch(() => [] as InventoryBatchWithDetails[]),
    repo
      .listBatches({
        expiryStatus: 'EXPIRED',
        stockAvailability: 'in_stock',
      })
      .catch(() => [] as InventoryBatchWithDetails[]),
    repo
      .listStockTransactions({ limit: 5 })
      .catch(() => [] as StockTransactionWithDetails[]),
  ])

  const hasQueryError = Boolean(
    prescriptions.error ||
      emergency.error ||
      medicines.error ||
      batches.error ||
      !summaryRes ||
      !supplierRes ||
      !dispensingSummaryRes
  )

  return {
    mode: 'live',
    summary: summaryRes,
    dispensingSummary: dispensingSummaryRes,
    supplierSummary: supplierRes,
    incomingPrescriptions: incomingRxRes,
    notifications: notificationsRes,
    alerts: {
      lowStockMedicines: lowStockRes,
      outOfStockMedicines: outOfStockRes,
      expiringSoonBatches: expiringSoonRes,
      expiredBatches: expiredRes,
    },
    recentTransactions: recentTxnsRes,
    stats: {
      pendingPrescriptions:
        dispensingSummaryRes?.pending_prescriptions ??
        (prescriptions.error ? null : prescriptions.count),
      pendingEmergency: emergency.error ? null : emergency.count,
      medicineCount:
        summaryRes?.active_medicines ??
        (medicines.error ? null : medicines.count),
      expiringBatches:
        summaryRes?.expiring_soon_batches_count ??
        (batches.error ? null : batches.count),
      hasQueryError,
    },
    isDevelopment: process.env.NODE_ENV === 'development',
  }
}

// ─── Dispensing Queue & Detail Queries ────────────────────────────────────────

export type NormalizedDispensingFilters = {
  search: string
  status: 'all' | PrescriptionStatus
  date: string
}

export type DispensingQueuePageResult =
  | {
      status: 'ready'
      mode: PharmacyDataSourceMode
      prescriptions: DispensingPrescriptionQueueItem[]
      summary: DispensingQueueSummary
      filters: NormalizedDispensingFilters
    }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
      filters: NormalizedDispensingFilters
    }
  | {
      status: 'error'
      message: string
      filters: NormalizedDispensingFilters
    }

const VALID_RX_STATUSES = new Set<PrescriptionStatus>([
  'PENDING',
  'DISPENSED',
  'CANCELLED',
])

export async function getDispensingQueuePageData(rawFilters: {
  q?: string
  status?: string
  date?: string
}): Promise<DispensingQueuePageResult> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canDispense.includes(user.profile.role)) {
    throw new Error('Prescription dispensing access denied.')
  }

  const rawStatus =
    typeof rawFilters.status === 'string'
      ? rawFilters.status.trim().toUpperCase()
      : ''
  const rawDate =
    typeof rawFilters.date === 'string' ? rawFilters.date.trim() : ''

  const filters: NormalizedDispensingFilters = {
    search:
      typeof rawFilters.q === 'string' ? rawFilters.q.trim().slice(0, 100) : '',
    status: VALID_RX_STATUSES.has(rawStatus as PrescriptionStatus)
      ? (rawStatus as PrescriptionStatus)
      : 'all',
    date: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '',
  }

  try {
    const repo = getPharmacyRepository(user.id)
    const [prescriptions, summary] = await Promise.all([
      repo.listDispensingPrescriptions({
        search: filters.search || undefined,
        status: filters.status,
        date: filters.date || undefined,
      }),
      repo.getDispensingQueueSummary(),
    ])

    return {
      status: 'ready',
      mode: repo.mode,
      prescriptions,
      summary,
      filters,
    }
  } catch (err) {
    if (
      err instanceof PharmacyRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
        filters,
      }
    }

    console.error('Dispensing queue lookup failed:', {
      name: err instanceof Error ? err.name : 'UnknownError',
    })

    return {
      status: 'error',
      message:
        'Unable to load the dispensing queue right now. Please refresh and try again.',
      filters,
    }
  }
}

export type DispensingDetailPageResult =
  | {
      status: 'ready'
      mode: PharmacyDataSourceMode
      detail: DispensingPrescriptionDetail
    }
  | { status: 'not_found' }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
    }
  | { status: 'error'; message: string }

export async function getDispensingDetailPageData(
  prescriptionId: string
): Promise<DispensingDetailPageResult> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canDispense.includes(user.profile.role)) {
    throw new Error('Prescription dispensing detail access denied.')
  }

  try {
    const repo = getPharmacyRepository(user.id)
    const detail = await repo.getDispensingPrescriptionDetail(
      prescriptionId.trim()
    )

    if (!detail) {
      return { status: 'not_found' }
    }

    return {
      status: 'ready',
      mode: repo.mode,
      detail,
    }
  } catch (err) {
    if (
      err instanceof PharmacyRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }

    console.error('Dispensing detail lookup failed:', {
      name: err instanceof Error ? err.name : 'UnknownError',
    })

    return {
      status: 'error',
      message:
        'Unable to load prescription dispensing details. Please refresh and try again.',
    }
  }
}

// ─── Supplier Management Query ────────────────────────────────────────────────

export type SuppliersPageResult =
  | {
      status: 'ready'
      mode: PharmacyDataSourceMode
      suppliers: SupplierWithCatalog[]
      summary: SupplierSummary
      activeMedicines: MedicineWithStockSummary[]
      filters: { search: string; active: 'all' | 'active' | 'inactive' }
    }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
    }
  | { status: 'error'; message: string }

export async function getSuppliersPageData(rawFilters: {
  q?: string
  active?: string
}): Promise<SuppliersPageResult> {
  const user = await getCurrentUser()
  if (!user || !PERMISSIONS.canDispense.includes(user.profile.role)) {
    throw new Error('Supplier management access denied.')
  }

  const search =
    typeof rawFilters.q === 'string' ? rawFilters.q.trim().slice(0, 100) : ''
  const rawActive =
    typeof rawFilters.active === 'string'
      ? rawFilters.active.trim().toLowerCase()
      : ''
  const active: 'all' | 'active' | 'inactive' =
    rawActive === 'active' || rawActive === 'inactive' ? rawActive : 'all'

  try {
    const repo = getPharmacyRepository(user.id)
    const [suppliers, summary, activeMedicines] = await Promise.all([
      repo.listSuppliers({
        search: search || undefined,
        isActive: active === 'all' ? 'all' : active === 'active',
      }),
      repo.getSupplierSummary(),
      repo.listMedicines({ isActive: true }),
    ])

    return {
      status: 'ready',
      mode: repo.mode,
      suppliers,
      summary,
      activeMedicines,
      filters: { search, active },
    }
  } catch (err) {
    if (
      err instanceof PharmacyRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }

    return {
      status: 'error',
      message:
        'Unable to load suppliers right now. Please refresh and try again.',
    }
  }
}

// ─── Emergency Medicine Finder Queries ────────────────────────────────────────

const VALID_EMF_STATUSES = new Set<EmergencyRequestStatus>([
  'PENDING',
  'ACCEPTED',
  'PARTIALLY_FULFILLED',
  'FULFILLED',
  'REJECTED',
  'CANCELLED',
])

const VALID_EMF_PRIORITIES = new Set<EmergencyPriority>([
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
])

export type EmergencyQueuePageResult =
  | {
      status: 'ready'
      mode: PharmacyDataSourceMode
      requests: EmergencyRequestQueueItem[]
      summary: EmergencyQueueSummary
      activeMedicines: MedicineWithStockSummary[]
      equipmentCatalog: readonly PreviewEquipmentCatalogItem[]
      canOpenPartnerSimulator: boolean
      filters: {
        search: string
        status: 'all' | EmergencyRequestStatus
        priority: 'all' | EmergencyPriority
        fulfillmentMode: 'all' | EmergencyFulfillmentMode
      }
    }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
    }
  | { status: 'error'; message: string }

export async function getEmergencyQueuePageData(rawFilters: {
  q?: string
  status?: string
  priority?: string
  mode?: string
}): Promise<EmergencyQueuePageResult> {
  const user = await getCurrentUser()
  if (!user || !PERMISSIONS.canDispense.includes(user.profile.role)) {
    throw new Error('Emergency Medicine Finder access denied.')
  }

  const search =
    typeof rawFilters.q === 'string' ? rawFilters.q.trim().slice(0, 100) : ''
  const rawStatus =
    typeof rawFilters.status === 'string'
      ? rawFilters.status.trim().toUpperCase()
      : ''
  const status: 'all' | EmergencyRequestStatus = VALID_EMF_STATUSES.has(
    rawStatus as EmergencyRequestStatus
  )
    ? (rawStatus as EmergencyRequestStatus)
    : 'all'
  const rawPriority =
    typeof rawFilters.priority === 'string'
      ? rawFilters.priority.trim().toUpperCase()
      : ''
  const priority: 'all' | EmergencyPriority = VALID_EMF_PRIORITIES.has(
    rawPriority as EmergencyPriority
  )
    ? (rawPriority as EmergencyPriority)
    : 'all'
  const rawMode =
    typeof rawFilters.mode === 'string'
      ? rawFilters.mode.trim().toUpperCase()
      : ''
  const fulfillmentMode: 'all' | EmergencyFulfillmentMode =
    rawMode === 'NEARBY_STORE_PICKUP' || rawMode === 'HOSPITAL_PROCUREMENT'
      ? rawMode
      : 'all'

  try {
    const repo = getPharmacyRepository(user.id)
    const [requests, summary, activeMedicines] = await Promise.all([
      repo.listEmergencyRequests({
        search: search || undefined,
        status,
        priority,
        fulfillmentMode,
      }),
      repo.getEmergencyQueueSummary(),
      repo.listMedicines({ isActive: true }),
    ])

    return {
      status: 'ready',
      mode: repo.mode,
      requests,
      summary,
      activeMedicines,
      equipmentCatalog: PREVIEW_EQUIPMENT_CATALOG,
      canOpenPartnerSimulator: user.profile.role === 'ADMIN',
      filters: { search, status, priority, fulfillmentMode },
    }
  } catch (err) {
    if (
      err instanceof PharmacyRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }

    return {
      status: 'error',
      message:
        'Unable to load emergency medicine requests. Please refresh and try again.',
    }
  }
}

export type EmergencyDetailPageResult =
  | {
      status: 'ready'
      mode: PharmacyDataSourceMode
      request: EmergencyRequestDetail
      canOpenPartnerSimulator: boolean
    }
  | { status: 'not_found' }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
    }
  | { status: 'error'; message: string }

export async function getEmergencyDetailPageData(
  requestId: string
): Promise<EmergencyDetailPageResult> {
  const user = await getCurrentUser()
  if (!user || !PERMISSIONS.canDispense.includes(user.profile.role)) {
    throw new Error('Emergency request detail access denied.')
  }

  try {
    const repo = getPharmacyRepository(user.id)
    const request = await repo.getEmergencyRequestById(requestId.trim())
    if (!request) return { status: 'not_found' }

    return {
      status: 'ready',
      mode: repo.mode,
      request,
      canOpenPartnerSimulator: user.profile.role === 'ADMIN',
    }
  } catch (err) {
    if (
      err instanceof PharmacyRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }

    return {
      status: 'error',
      message:
        'Unable to load emergency request details. Please refresh and try again.',
    }
  }
}

// ─── Phase 05C: Admin-Only Partner Medical Store Simulator Query ──────────────

export type PartnerStoreSimulatorPageResult =
  | {
      status: 'ready'
      mode: PharmacyDataSourceMode
      overview: PartnerStoreSimulatorOverview
    }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
    }
  | { status: 'error'; message: string }

export async function getPartnerStoreSimulatorPageData(
  storeId?: string
): Promise<PartnerStoreSimulatorPageResult> {
  const user = await getCurrentUser()
  // Strictly ADMIN-only preview simulator (no external user access, no RBAC weakening)
  if (!user || user.profile.role !== 'ADMIN') {
    throw new Error(
      'Partner Medical Store Simulator is restricted to authorized administrators.'
    )
  }

  try {
    const repo = getPharmacyRepository(user.id)
    const overview = await repo.getPartnerStoreSimulatorOverview(
      storeId?.trim() || undefined
    )
    return {
      status: 'ready',
      mode: repo.mode,
      overview,
    }
  } catch (err) {
    if (
      err instanceof PharmacyRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }

    return {
      status: 'error',
      message:
        'Unable to load the Partner Medical Store Simulator. Please refresh and try again.',
    }
  }
}
