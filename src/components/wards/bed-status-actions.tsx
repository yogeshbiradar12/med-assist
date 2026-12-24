'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2,
  Wrench,
  BookmarkCheck,
  Lock,
  Loader2,
  AlertCircle,
} from 'lucide-react'

import type { BedStatus } from '@/types/database'
import { updateBedStatusAction } from '@/lib/wards/actions'
import {
  getAllowedOperationalBedTransitions,
  type OperationalBedStatus,
} from '@/lib/wards/utils'

type Props = {
  bedId: string
  currentStatus: BedStatus
  hasActiveAdmission: boolean
  wardIsActive: boolean
}

const ACTION_CONFIG: Record<
  OperationalBedStatus,
  {
    label: string
    buttonClass: string
    icon: typeof CheckCircle2
  }
> = {
  AVAILABLE: {
    label: 'Mark Available',
    buttonClass:
      'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
    icon: CheckCircle2,
  },
  RESERVED: {
    label: 'Reserve',
    buttonClass: 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100',
    icon: BookmarkCheck,
  },
  MAINTENANCE: {
    label: 'Maintenance',
    buttonClass: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100',
    icon: Wrench,
  },
}

export function BedStatusActions({
  bedId,
  currentStatus,
  hasActiveAdmission,
  wardIsActive,
}: Props) {
  const router = useRouter()
  const [pendingStatus, setPendingStatus] =
    useState<OperationalBedStatus | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const allowedTransitions = getAllowedOperationalBedTransitions(
    currentStatus,
    hasActiveAdmission,
    wardIsActive
  )

  const isOccupiedLocked = currentStatus === 'OCCUPIED' || hasActiveAdmission
  const isBusy = pendingStatus !== null

  async function handleStatusChange(nextStatus: OperationalBedStatus) {
    if (isBusy) return

    setPendingStatus(nextStatus)
    setErrorMessage(null)
    setSuccessMessage(null)

    try {
      const result = await updateBedStatusAction({
        bedId,
        status: nextStatus,
      })

      if (result.error) {
        setErrorMessage(result.error)
      } else {
        setSuccessMessage(
          nextStatus === 'AVAILABLE'
            ? 'Bed marked available.'
            : nextStatus === 'RESERVED'
              ? 'Bed marked reserved.'
              : 'Bed placed under maintenance.'
        )
        router.refresh()
      }
    } catch {
      setErrorMessage('Could not update bed status. Please refresh and retry.')
    } finally {
      setPendingStatus(null)
    }
  }

  if (isOccupiedLocked) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/60 px-2.5 py-1.5 text-xs font-medium text-rose-700"
        title="Occupied beds are managed automatically by admission and discharge workflows"
      >
        <Lock className="h-3.5 w-3.5 shrink-0" />
        Admission-managed
      </span>
    )
  }

  if (allowedTransitions.length === 0) {
    return (
      <span className="text-xs text-muted-foreground">
        {wardIsActive ? 'No transitions available' : 'Ward inactive'}
      </span>
    )
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {allowedTransitions.map((nextStatus) => {
          const config = ACTION_CONFIG[nextStatus]
          const Icon = config.icon
          const isThisPending = pendingStatus === nextStatus

          return (
            <button
              key={nextStatus}
              type="button"
              disabled={isBusy}
              onClick={() => handleStatusChange(nextStatus)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${config.buttonClass}`}
            >
              {isThisPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Icon className="h-3.5 w-3.5" />
              )}
              {config.label}
            </button>
          )
        })}
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="inline-flex items-center gap-1 text-xs font-medium text-rose-700"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {errorMessage}
        </p>
      )}

      {successMessage && (
        <p
          role="status"
          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          {successMessage}
        </p>
      )}
    </div>
  )
}
