import type {
  DispensingStockReadiness,
  PreviewPackingStatus,
} from '@/lib/pharmacy/dispensing-types'

const READINESS_META: Record<
  DispensingStockReadiness,
  { label: string; badgeClass: string; dotClass: string }
> = {
  READY: {
    label: 'Stock Ready',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  ALTERNATIVE_AVAILABLE: {
    label: 'Shortage · Alt Found',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  SHORTAGE: {
    label: 'Stock Shortage',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
    dotClass: 'bg-[#DC2626]',
  },
  DISPENSED: {
    label: 'Fulfilled',
    badgeClass: 'border-teal-200 bg-teal-50 text-[#0F766E]',
    dotClass: 'bg-[#0F766E]',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
    dotClass: 'bg-slate-400',
  },
}

export function StockReadinessBadge({
  readiness,
}: {
  readiness: DispensingStockReadiness
}) {
  const meta = READINESS_META[readiness]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}

const PACKING_META: Record<
  PreviewPackingStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  NEW_PRESCRIPTION: {
    label: 'New Prescription',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClass: 'bg-sky-600',
  },
  PACKING: {
    label: 'Packing',
    badgeClass: 'border-purple-200 bg-purple-50 text-purple-800',
    dotClass: 'bg-purple-600',
  },
  READY_FOR_COLLECTION: {
    label: 'Ready for Collection',
    badgeClass: 'border-teal-200 bg-teal-50 text-[#0F766E]',
    dotClass: 'bg-[#0F766E]',
  },
  DISPENSED: {
    label: 'Dispensed',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
}

export function PackingStatusBadge({
  status,
}: {
  status: PreviewPackingStatus
}) {
  const meta = PACKING_META[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}
