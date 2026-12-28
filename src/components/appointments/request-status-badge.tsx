import type { AppointmentRequestStatus } from '@/types/database'
import { APPOINTMENT_REQUEST_STATUS_META } from '@/lib/appointments/utils'

export function AppointmentRequestStatusBadge({
  status,
}: {
  status: AppointmentRequestStatus
}) {
  const meta = APPOINTMENT_REQUEST_STATUS_META[status]

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}
