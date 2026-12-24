import type { BedStatus } from '@/types/database'
import { BED_STATUS_META } from '@/lib/wards/utils'

export function BedStatusBadge({ status }: { status: BedStatus }) {
  const meta = BED_STATUS_META[status]

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${meta.badgeClass}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
      />
      {meta.label}
    </span>
  )
}
