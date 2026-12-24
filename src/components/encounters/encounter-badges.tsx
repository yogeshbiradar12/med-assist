import type { EncounterStatus, EncounterType } from '@/types/database'
import {
  ENCOUNTER_STATUS_META,
  ENCOUNTER_TYPE_META,
} from '@/lib/encounters/utils'

export function EncounterStatusBadge({
  status,
}: {
  status: EncounterStatus
}) {
  const meta = ENCOUNTER_STATUS_META[status]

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

export function EncounterTypeBadge({
  type,
  compact = false,
}: {
  type: EncounterType
  compact?: boolean
}) {
  const meta = ENCOUNTER_TYPE_META[type]

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
    >
      {compact ? meta.shortLabel : meta.label}
    </span>
  )
}
