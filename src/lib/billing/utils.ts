import type { InvoiceStatus, PaymentMethod } from '@/types/database'

export const BILLING_IST_TIMEZONE = 'Asia/Kolkata'

export const INVOICE_STATUSES: InvoiceStatus[] = [
  'DRAFT',
  'ISSUED',
  'PARTIALLY_PAID',
  'PAID',
  'OVERDUE',
  'CANCELLED',
]

export const PAYMENT_METHODS: PaymentMethod[] = [
  'CASH',
  'UPI',
  'CARD',
  'BANK_TRANSFER',
  'INSURANCE',
]

export const INVOICE_ITEM_CATEGORIES = [
  'CONSULTATION',
  'MEDICINE',
  'LAB',
  'ROOM',
  'PROCEDURE',
  'OTHER',
] as const

export const INVOICE_STATUS_META: Record<
  InvoiceStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  DRAFT: {
    label: 'Draft',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClass: 'bg-slate-400',
  },
  ISSUED: {
    label: 'Issued',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClass: 'bg-sky-600',
  },
  PARTIALLY_PAID: {
    label: 'Partially Paid',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  PAID: {
    label: 'Paid',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  OVERDUE: {
    label: 'Overdue',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
    dotClass: 'bg-[#DC2626]',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-500',
    dotClass: 'bg-slate-400',
  },
}

export const PAYMENT_METHOD_META: Record<
  PaymentMethod,
  { label: string; badgeClass: string }
> = {
  CASH: {
    label: 'Cash',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  UPI: {
    label: 'UPI (Manual)',
    badgeClass: 'border-teal-200 bg-teal-50 text-[#0F766E]',
  },
  CARD: {
    label: 'Card (Manual)',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
  },
  BANK_TRANSFER: {
    label: 'Bank Transfer (Manual)',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  },
  INSURANCE: {
    label: 'Insurance',
    badgeClass: 'border-purple-200 bg-purple-50 text-purple-800',
  },
}

// ─── Exact Integer Paise Currency Math ────────────────────────────────────────

/**
 * Converts INR decimal rupees to integer paise to prevent IEEE-754 drift.
 */
export function toPaise(rupees: number): number {
  return Math.round(rupees * 100)
}

export function fromPaise(paise: number): number {
  return Number((paise / 100).toFixed(2))
}

export function calculateLineTotalPaise(
  quantity: number,
  unitPriceRupees: number,
  discountRupees = 0
): { grossPaise: number; discountPaise: number; totalPaise: number } {
  const grossPaise = Math.round(quantity * toPaise(unitPriceRupees))
  const discountPaise = toPaise(discountRupees)
  return {
    grossPaise,
    discountPaise,
    totalPaise: grossPaise - discountPaise,
  }
}

export function calculateInvoiceTotalsPaise(
  items: { quantity: number; unit_price: number; discount?: number }[],
  invoiceDiscountRupees = 0,
  taxRupees = 0
): {
  subtotalPaise: number
  discountPaise: number
  taxPaise: number
  totalPaise: number
} {
  let subtotalPaise = 0
  for (const item of items) {
    const line = calculateLineTotalPaise(
      item.quantity,
      item.unit_price,
      item.discount ?? 0
    )
    subtotalPaise += line.totalPaise
  }
  const discountPaise = toPaise(invoiceDiscountRupees)
  const taxPaise = toPaise(taxRupees)
  const totalPaise = subtotalPaise - discountPaise + taxPaise

  return { subtotalPaise, discountPaise, taxPaise, totalPaise }
}

// ─── IST Date & Formatting Helpers ────────────────────────────────────────────

export function getBillingTodayISTDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BILLING_IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDaysToISODate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d) + days * 24 * 60 * 60 * 1000)
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

export function formatBillingISTDate(isoDateOrTimestamp: string): string {
  const value = /^\d{4}-\d{2}-\d{2}$/.test(isoDateOrTimestamp)
    ? `${isoDateOrTimestamp}T00:00:00+05:30`
    : isoDateOrTimestamp

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: BILLING_IST_TIMEZONE,
  }).format(new Date(value))
}

export function formatBillingISTDateTime(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: BILLING_IST_TIMEZONE,
  }).format(new Date(isoTimestamp))
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function isInvoicePayableStatus(status: InvoiceStatus): boolean {
  return (
    status === 'ISSUED' ||
    status === 'PARTIALLY_PAID' ||
    status === 'OVERDUE'
  )
}
