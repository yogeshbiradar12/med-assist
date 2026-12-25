import type { LabOrderStatus, LabResultStatus } from '@/types/database'
import {
  LAB_ORDER_STATUS_META,
  LAB_RESULT_STATUS_META,
} from '@/lib/laboratory/utils'

export function LabOrderStatusBadge({ status }: { status: LabOrderStatus }) {
  const meta = LAB_ORDER_STATUS_META[status]

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}

export function LabResultStatusBadge({
  status,
  isFinalized,
  hasDraftValue = false,
}: {
  status: LabResultStatus | null
  isFinalized: boolean
  hasDraftValue?: boolean
}) {
  if (!isFinalized || !status) {
    if (hasDraftValue) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
          <span className="h-1.5 w-1.5 rounded-full bg-sky-600" />
          Draft (Unfinalized)
        </span>
      )
    }

    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
        Pending Result
      </span>
    )
  }

  const meta = LAB_RESULT_STATUS_META[status]

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}
