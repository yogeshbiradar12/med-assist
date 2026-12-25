import type { PrescriptionStatus } from '@/types/database'
import { PRESCRIPTION_STATUS_META } from '@/lib/prescriptions/utils'

export function PrescriptionStatusBadge({
  status,
}: {
  status: PrescriptionStatus
}) {
  const meta = PRESCRIPTION_STATUS_META[status]

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}
