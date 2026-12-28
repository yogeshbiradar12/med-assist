import type { EmergencyRequestStatus } from '@/types/database'
import type {
  EmergencyFulfillmentMode,
  EmergencyItemCategory,
  PartnerStoreAttemptResult,
  PreviewEmfOperationalStatus,
} from '@/lib/pharmacy/emf-hopping-types'
import type {
  EmergencyPriority,
  SupplierAvailabilityStatus,
} from '@/lib/pharmacy/emf-types'

const EMF_STATUS_META: Record<
  EmergencyRequestStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  PENDING: {
    label: 'Pending',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  ACCEPTED: {
    label: 'Supplier Confirmed',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClass: 'bg-sky-600',
  },
  PARTIALLY_FULFILLED: {
    label: 'Partially Fulfilled',
    badgeClass: 'border-purple-200 bg-purple-50 text-purple-800',
    dotClass: 'bg-purple-600',
  },
  FULFILLED: {
    label: 'Fulfilled',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
    dotClass: 'bg-[#DC2626]',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
    dotClass: 'bg-slate-400',
  },
}

const PRIORITY_META: Record<
  EmergencyPriority,
  { label: string; badgeClass: string }
> = {
  CRITICAL: {
    label: 'Critical',
    badgeClass: 'border-red-300 bg-red-100 text-[#DC2626]',
  },
  HIGH: {
    label: 'High',
    badgeClass: 'border-orange-200 bg-orange-50 text-orange-800',
  },
  MEDIUM: {
    label: 'Medium',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  LOW: {
    label: 'Low',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
  },
}

export function EmergencyStatusBadge({
  status,
}: {
  status: EmergencyRequestStatus
}) {
  const meta = EMF_STATUS_META[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}

export function EmergencyPriorityBadge({
  priority,
}: {
  priority: EmergencyPriority
}) {
  const meta = PRIORITY_META[priority]
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide whitespace-nowrap ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  )
}

export function AvailabilityStatusBadge({
  status,
}: {
  status: SupplierAvailabilityStatus
}) {
  if (status === 'CONFIRMED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
        Confirmed (Manual)
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 whitespace-nowrap">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      Reported (Unconfirmed)
    </span>
  )
}

export function FulfillmentModeBadge({
  mode,
}: {
  mode: EmergencyFulfillmentMode
}) {
  if (mode === 'NEARBY_STORE_PICKUP') {
    return (
      <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-800 whitespace-nowrap">
        Nearby Store Pickup
      </span>
    )
  }

  return (
    <span className="inline-flex items-center rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#0F766E] whitespace-nowrap">
      Hospital Procurement
    </span>
  )
}

export function ItemCategoryBadge({
  category,
}: {
  category: EmergencyItemCategory
}) {
  const styles: Record<EmergencyItemCategory, { label: string; cls: string }> = {
    MEDICINE: {
      label: 'Medicine',
      cls: 'border-slate-200 bg-slate-100 text-slate-700',
    },
    MEDICAL_EQUIPMENT: {
      label: 'Medical Equipment',
      cls: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    },
    MEDICAL_SUPPLIES: {
      label: 'Medical Supplies',
      cls: 'border-purple-200 bg-purple-50 text-purple-800',
    },
  }
  const meta = styles[category]
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${meta.cls}`}
    >
      {meta.label}
    </span>
  )
}

export function HoppingOperationalStatusBadge({
  status,
}: {
  status: PreviewEmfOperationalStatus
}) {
  const styles: Record<
    PreviewEmfOperationalStatus,
    { label: string; cls: string }
  > = {
    SEARCHING: {
      label: 'Searching Stores',
      cls: 'border-amber-200 bg-amber-50 text-amber-800',
    },
    AWAITING_STORE_RESPONSE: {
      label: 'Awaiting Store Response',
      cls: 'border-amber-300 bg-amber-100 text-amber-900',
    },
    ACCEPTED: {
      label: 'Store Accepted',
      cls: 'border-sky-200 bg-sky-50 text-sky-800',
    },
    PACKING: {
      label: 'Packing at Store',
      cls: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    },
    READY_FOR_PICKUP: {
      label: 'Ready for Pickup',
      cls: 'border-teal-300 bg-teal-100 text-[#0F766E]',
    },
    COLLECTED: {
      label: 'Collected',
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    },
    UNRESOLVED: {
      label: 'Unresolved (Exhausted)',
      cls: 'border-red-300 bg-red-100 text-[#DC2626]',
    },
    CANCELLED: {
      label: 'Cancelled',
      cls: 'border-slate-200 bg-slate-100 text-slate-600',
    },
  }
  const meta = styles[status]
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.cls}`}
    >
      {meta.label}
    </span>
  )
}

export function AttemptResultBadge({
  result,
}: {
  result: PartnerStoreAttemptResult
}) {
  const styles: Record<
    PartnerStoreAttemptResult,
    { label: string; cls: string }
  > = {
    PENDING_RESPONSE: {
      label: 'Awaiting Response',
      cls: 'border-amber-200 bg-amber-50 text-amber-800',
    },
    ACCEPTED: {
      label: 'Accepted',
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    },
    REJECTED: {
      label: 'Rejected',
      cls: 'border-red-200 bg-red-50 text-[#DC2626]',
    },
    INSUFFICIENT_STOCK: {
      label: 'Insufficient Stock',
      cls: 'border-orange-200 bg-orange-50 text-orange-800',
    },
    TIMED_OUT: {
      label: 'Timed Out',
      cls: 'border-slate-300 bg-slate-100 text-slate-700',
    },
    CANCELLED: {
      label: 'Cancelled',
      cls: 'border-slate-200 bg-slate-100 text-slate-500',
    },
  }
  const meta = styles[result]
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${meta.cls}`}
    >
      {meta.label}
    </span>
  )
}
