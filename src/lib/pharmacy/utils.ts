import type {
  InventoryBatch,
  Medicine,
  StockTransactionType,
} from '@/types/database'
import type {
  ExpiryStatus,
  MedicineWithStockSummary,
  PharmacyInventorySummary,
  StockLevelStatus,
} from './types'

// ─── Constants ────────────────────────────────────────────────────────────────

export const PHARMACY_IST_TIMEZONE = 'Asia/Kolkata'

/**
 * Temporary preview-only low-stock threshold (units).
 * The public.medicines table currently has no reorder_level column;
 * replace with a persisted column once coordinated in a future migration.
 */
export const PREVIEW_LOW_STOCK_THRESHOLD = 10

export const EXPIRY_WARNING_DAYS = 30

export const MEDICINE_CATEGORIES = [
  'ANTIBIOTIC',
  'ANALGESIC',
  'ANTIDIABETIC',
  'STATIN',
  'ANTACID',
  'EMERGENCY',
  'IV_FLUID',
  'OPIOID',
  'CARDIOVASCULAR',
  'RESPIRATORY',
  'ANTIHISTAMINE',
  'VITAMIN',
  'OTHER',
] as const

export const MEDICINE_FORMS = [
  'TABLET',
  'CAPSULE',
  'SYRUP',
  'INJECTION',
  'INFUSION',
  'OINTMENT',
  'DROPS',
  'INHALER',
  'POWDER',
  'OTHER',
] as const

export const STOCK_TRANSACTION_TYPES: StockTransactionType[] = [
  'IN',
  'OUT',
  'ADJUSTMENT',
  'RETURN',
  'EXPIRED',
]

// ─── Status Badge Metadata ────────────────────────────────────────────────────

export const EXPIRY_STATUS_META: Record<
  ExpiryStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  HEALTHY: {
    label: 'Valid',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  EXPIRING_SOON: {
    label: 'Expiring Soon',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  EXPIRED: {
    label: 'Expired',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
    dotClass: 'bg-red-600',
  },
}

export const STOCK_LEVEL_META: Record<
  StockLevelStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  IN_STOCK: {
    label: 'In Stock',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  LOW_STOCK: {
    label: 'Low Stock',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  OUT_OF_STOCK: {
    label: 'Out of Stock',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
    dotClass: 'bg-red-600',
  },
}

export const STOCK_TRANSACTION_META: Record<
  StockTransactionType,
  { label: string; badgeClass: string; signHint: 'positive' | 'negative' | 'signed' }
> = {
  IN: {
    label: 'Stock In',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    signHint: 'positive',
  },
  OUT: {
    label: 'Stock Out',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    signHint: 'negative',
  },
  ADJUSTMENT: {
    label: 'Adjustment',
    badgeClass: 'border-purple-200 bg-purple-50 text-purple-800',
    signHint: 'signed',
  },
  RETURN: {
    label: 'Return',
    badgeClass: 'border-teal-200 bg-teal-50 text-teal-800',
    signHint: 'positive',
  },
  EXPIRED: {
    label: 'Expired Write-Off',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
    signHint: 'negative',
  },
}

// ─── IST Date & Expiry Utilities ──────────────────────────────────────────────

const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Kolkata (IST).
 */
export function getTodayISTDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: PHARMACY_IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

function parseISODateToUTC(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

/**
 * Adds a signed number of days to a YYYY-MM-DD calendar date.
 */
export function addDaysToISTDate(isoDate: string, days: number): string {
  const utcMs = parseISODateToUTC(isoDate) + days * MS_PER_DAY
  const d = new Date(utcMs)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Returns whole calendar days from baseIsoDate (default: today IST) to targetIsoDate.
 * Negative values indicate a past/expired date.
 */
export function diffDaysFromISTDate(
  targetIsoDate: string,
  baseIsoDate: string = getTodayISTDate()
): number {
  const diffMs =
    parseISODateToUTC(targetIsoDate) - parseISODateToUTC(baseIsoDate)
  return Math.round(diffMs / MS_PER_DAY)
}

export function isBatchExpired(
  expiryDate: string,
  todayIST: string = getTodayISTDate()
): boolean {
  return diffDaysFromISTDate(expiryDate, todayIST) < 0
}

export function getBatchExpiryStatus(
  expiryDate: string,
  todayIST: string = getTodayISTDate()
): ExpiryStatus {
  const days = diffDaysFromISTDate(expiryDate, todayIST)
  if (days < 0) {
    return 'EXPIRED'
  }
  if (days <= EXPIRY_WARNING_DAYS) {
    return 'EXPIRING_SOON'
  }
  return 'HEALTHY'
}

/**
 * A batch contributes to usable stock only when it has positive quantity
 * and has not expired relative to today's IST date.
 */
export function isBatchUsable(
  batch: Pick<InventoryBatch, 'quantity' | 'expiry_date'>,
  todayIST: string = getTodayISTDate()
): boolean {
  return batch.quantity > 0 && !isBatchExpired(batch.expiry_date, todayIST)
}

// ─── Stock & Summary Calculations ─────────────────────────────────────────────

export function getStockLevelStatus(
  usableStock: number,
  lowStockThreshold: number = PREVIEW_LOW_STOCK_THRESHOLD
): StockLevelStatus {
  if (usableStock <= 0) {
    return 'OUT_OF_STOCK'
  }
  if (usableStock <= lowStockThreshold) {
    return 'LOW_STOCK'
  }
  return 'IN_STOCK'
}

/**
 * Mirrors the sign convention in migration 005 (apply_stock_transaction):
 * - OUT and EXPIRED reduce stock (negative)
 * - IN and RETURN increase stock (positive)
 * - ADJUSTMENT uses caller-provided sign
 */
export function computeSignedStockQuantity(
  transactionType: StockTransactionType,
  quantity: number
): number {
  if (transactionType === 'OUT' || transactionType === 'EXPIRED') {
    return -Math.abs(quantity)
  }
  if (transactionType === 'IN' || transactionType === 'RETURN') {
    return Math.abs(quantity)
  }
  return quantity
}

export function computeMedicineStockSummary(
  medicine: Medicine,
  batches: InventoryBatch[],
  todayIST: string = getTodayISTDate()
): MedicineWithStockSummary {
  let usableStock = 0
  let expiredStock = 0
  let activeBatchCount = 0
  let expiringSoonBatchCount = 0
  let expiredBatchCount = 0
  let nearestExpiryDate: string | null = null

  for (const batch of batches) {
    if (batch.medicine_id !== medicine.id) continue

    const expiryStatus = getBatchExpiryStatus(batch.expiry_date, todayIST)

    if (expiryStatus === 'EXPIRED') {
      expiredStock += batch.quantity
      if (batch.quantity > 0) {
        expiredBatchCount += 1
      }
      continue
    }

    // Only non-expired batches count toward usable stock
    usableStock += batch.quantity
    if (batch.quantity > 0) {
      activeBatchCount += 1
      if (expiryStatus === 'EXPIRING_SOON') {
        expiringSoonBatchCount += 1
      }
      if (!nearestExpiryDate || batch.expiry_date < nearestExpiryDate) {
        nearestExpiryDate = batch.expiry_date
      }
    }
  }

  const stockStatus = getStockLevelStatus(
    usableStock,
    PREVIEW_LOW_STOCK_THRESHOLD
  )
  const medicineBatchesCount = batches.filter(
    (b) => b.medicine_id === medicine.id
  ).length

  return {
    ...medicine,
    usable_stock: usableStock,
    expired_stock: expiredStock,
    total_batch_count: medicineBatchesCount,
    active_batch_count: activeBatchCount,
    expiring_soon_batch_count: expiringSoonBatchCount,
    expired_batch_count: expiredBatchCount,
    nearest_expiry_date: nearestExpiryDate,
    stock_status: stockStatus,
    is_low_stock:
      medicine.is_active &&
      (stockStatus === 'LOW_STOCK' || stockStatus === 'OUT_OF_STOCK'),
  }
}

export function computePharmacyInventorySummary(
  medicines: Medicine[],
  batches: InventoryBatch[],
  todayIST: string = getTodayISTDate()
): PharmacyInventorySummary {
  const summaries = medicines.map((medicine) =>
    computeMedicineStockSummary(medicine, batches, todayIST)
  )

  let activeMedicines = 0
  let inactiveMedicines = 0
  let totalUsableUnits = 0
  let totalExpiredUnits = 0
  let lowStockMedicinesCount = 0
  let outOfStockMedicinesCount = 0

  for (const item of summaries) {
    if (item.is_active) {
      activeMedicines += 1
      if (item.stock_status === 'LOW_STOCK') {
        lowStockMedicinesCount += 1
      } else if (item.stock_status === 'OUT_OF_STOCK') {
        outOfStockMedicinesCount += 1
      }
    } else {
      inactiveMedicines += 1
    }

    totalUsableUnits += item.usable_stock
    totalExpiredUnits += item.expired_stock
  }

  let expiringSoonBatchesCount = 0
  let expiredBatchesCount = 0

  for (const batch of batches) {
    if (batch.quantity <= 0) continue
    const status = getBatchExpiryStatus(batch.expiry_date, todayIST)
    if (status === 'EXPIRING_SOON') {
      expiringSoonBatchesCount += 1
    } else if (status === 'EXPIRED') {
      expiredBatchesCount += 1
    }
  }

  return {
    total_medicines: medicines.length,
    active_medicines: activeMedicines,
    inactive_medicines: inactiveMedicines,
    total_batches: batches.length,
    total_usable_units: totalUsableUnits,
    total_expired_units: totalExpiredUnits,
    low_stock_medicines_count: lowStockMedicinesCount,
    out_of_stock_medicines_count: outOfStockMedicinesCount,
    expiring_soon_batches_count: expiringSoonBatchesCount,
    expired_batches_count: expiredBatchesCount,
    low_stock_threshold: PREVIEW_LOW_STOCK_THRESHOLD,
  }
}

// ─── Formatting Helpers ───────────────────────────────────────────────────────

export function formatPharmacyISTDate(isoDateOrTimestamp: string): string {
  const value = /^\d{4}-\d{2}-\d{2}$/.test(isoDateOrTimestamp)
    ? `${isoDateOrTimestamp}T00:00:00+05:30`
    : isoDateOrTimestamp

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: PHARMACY_IST_TIMEZONE,
  }).format(new Date(value))
}

export function formatPharmacyISTDateTime(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: PHARMACY_IST_TIMEZONE,
  }).format(new Date(isoTimestamp))
}

export function formatINRCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}
