import { FlaskConical } from 'lucide-react'
import type { StockTransactionType } from '@/types/database'
import type { ExpiryStatus, StockLevelStatus } from '@/lib/pharmacy/types'
import {
  EXPIRY_STATUS_META,
  STOCK_LEVEL_META,
  STOCK_TRANSACTION_META,
} from '@/lib/pharmacy/utils'

export function StockLevelBadge({ status }: { status: StockLevelStatus }) {
  const meta = STOCK_LEVEL_META[status]

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}

export function ExpiryStatusBadge({
  status,
  daysUntilExpiry,
}: {
  status: ExpiryStatus
  daysUntilExpiry?: number
}) {
  const meta = EXPIRY_STATUS_META[status]
  let suffix = ''
  if (typeof daysUntilExpiry === 'number') {
    if (daysUntilExpiry < 0) {
      suffix = ` (${Math.abs(daysUntilExpiry)}d ago)`
    } else if (daysUntilExpiry === 0) {
      suffix = ' (Today)'
    } else if (status === 'EXPIRING_SOON') {
      suffix = ` (${daysUntilExpiry}d)`
    }
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
      {suffix}
    </span>
  )
}

export function StockTransactionTypeBadge({
  type,
}: {
  type: StockTransactionType
}) {
  const meta = STOCK_TRANSACTION_META[type]
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  )
}

export function MedicineActiveBadge({ isActive }: { isActive: boolean }) {
  if (isActive) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E] whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-[#0F766E]" />
        Active
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
      Inactive
    </span>
  )
}

export function PrescriptionRequirementBadge({
  requiresPrescription,
}: {
  requiresPrescription: boolean
}) {
  if (requiresPrescription) {
    return (
      <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800 whitespace-nowrap">
        Rx Required
      </span>
    )
  }

  return (
    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 whitespace-nowrap">
      OTC
    </span>
  )
}

export function PreviewModeBanner() {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-200/70 text-amber-800">
          <FlaskConical className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-semibold">
            Preview Mode — Fictional Mock Data (No Database Writes)
          </p>
          <p className="text-xs text-amber-800">
            Changes stay isolated to your local development session and do not
            affect Supabase or other users.
          </p>
        </div>
      </div>
      <span className="rounded-full border border-amber-300 bg-white/80 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-amber-900">
        Dev Preview Only
      </span>
    </div>
  )
}
