import type { LabOrderStatus, LabResultStatus } from '@/types/database'

export const IST_TIMEZONE = 'Asia/Kolkata'

export const LAB_ORDER_STATUSES: LabOrderStatus[] = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
]

export const LAB_RESULT_STATUSES: LabResultStatus[] = [
  'NORMAL',
  'ABNORMAL',
  'CRITICAL',
]

export const LAB_ORDER_STATUS_META: Record<
  LabOrderStatus,
  {
    label: string
    badgeClass: string
    dotClass: string
  }
> = {
  PENDING: {
    label: 'Pending',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClass: 'bg-sky-600',
  },
  COMPLETED: {
    label: 'Completed',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClass: 'bg-slate-500',
  },
}

export const LAB_RESULT_STATUS_META: Record<
  LabResultStatus,
  {
    label: string
    badgeClass: string
    dotClass: string
  }
> = {
  NORMAL: {
    label: 'Normal',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  ABNORMAL: {
    label: 'Abnormal',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  CRITICAL: {
    label: 'Critical',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    dotClass: 'bg-rose-600',
  },
}

export function formatLabOrderCode(labOrderId: string): string {
  return `LAB-${labOrderId.slice(0, 8).toUpperCase()}`
}

export function formatLabISTDateTime(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST_TIMEZONE,
  }).format(new Date(isoTimestamp))
}

export function formatCatalogPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || Number.isNaN(Number(price))) {
    return '—'
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(price))
}
