import type {
  CatalogMedicineOption,
  PrescriptionStatus,
} from '@/types/database'

export const IST_TIMEZONE = 'Asia/Kolkata'

export const PRESCRIPTION_STATUSES: PrescriptionStatus[] = [
  'PENDING',
  'DISPENSED',
  'CANCELLED',
]

export const PRESCRIPTION_STATUS_META: Record<
  PrescriptionStatus,
  {
    label: string
    badgeClass: string
    dotClass: string
  }
> = {
  PENDING: {
    label: 'Pending Dispensing',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  DISPENSED: {
    label: 'Dispensed',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClass: 'bg-slate-500',
  },
}

export function formatPrescriptionCode(prescriptionId: string): string {
  return `RX-${prescriptionId.slice(0, 8).toUpperCase()}`
}

export function formatPrescriptionISTDateTime(isoTimestamp: string): string {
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

export function formatPrescriptionISTDate(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: IST_TIMEZONE,
  }).format(new Date(isoTimestamp))
}

export function formatMedicineDisplayLabel(
  medicine: Pick<
    CatalogMedicineOption,
    'name' | 'generic_name' | 'form' | 'strength' | 'unit'
  >
): string {
  const parts = [medicine.name]
  if (medicine.form) {
    parts.push(medicine.form)
  }
  if (medicine.generic_name && medicine.generic_name !== medicine.name) {
    parts.push(`(${medicine.generic_name})`)
  }
  return parts.join(' · ')
}
