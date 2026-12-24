'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2,
  XCircle,
  UserX,
  Play,
  CheckCheck,
  Loader2,
  AlertCircle,
  Clock,
} from 'lucide-react'

import type { AppointmentStatus } from '@/types/database'
import { updateAppointmentStatusAction } from '@/lib/appointments/actions'
import { formatISTTime } from '@/lib/appointments/utils'

type ActionMode = 'receptionist' | 'doctor'

type Props = {
  appointmentId: string
  currentStatus: AppointmentStatus
  scheduledAt: string
  mode: ActionMode
  serverNowIso: string
}

export function AppointmentStatusActions({
  appointmentId,
  currentStatus,
  scheduledAt,
  mode,
  serverNowIso,
}: Props) {
  const router = useRouter()
  const [nowMs, setNowMs] = useState(() => Date.parse(serverNowIso))
  const [pendingStatus, setPendingStatus] =
    useState<AppointmentStatus | null>(null)
  const [confirmingStatus, setConfirmingStatus] =
    useState<AppointmentStatus | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now())
    }, 30_000)
    return () => window.clearInterval(interval)
  }, [])

  const scheduledMs = Date.parse(scheduledAt)
  const hasArrived = Number.isFinite(scheduledMs) && scheduledMs <= nowMs
  const isBusy = pendingStatus !== null

  async function runTransition(nextStatus: AppointmentStatus) {
    if (isBusy) return

    setPendingStatus(nextStatus)
    setConfirmingStatus(null)
    setErrorMessage(null)
    setSuccessMessage(null)

    try {
      const response = await updateAppointmentStatusAction({
        appointmentId,
        status: nextStatus,
      })

      if (response.error) {
        setErrorMessage(response.error)
      } else {
        const labels: Record<AppointmentStatus, string> = {
          SCHEDULED: 'Scheduled',
          CONFIRMED: 'Appointment confirmed.',
          IN_PROGRESS: 'Consultation started.',
          COMPLETED: 'Appointment completed.',
          CANCELLED: 'Appointment cancelled.',
          NO_SHOW: 'Marked as no-show.',
        }
        setSuccessMessage(labels[nextStatus])
        router.refresh()
      }
    } catch {
      setErrorMessage(
        'Could not update appointment status. Please refresh and try again.'
      )
    } finally {
      setPendingStatus(null)
    }
  }

  // Inline confirmation bar for destructive / irreversible actions (Cancel, No-Show)
  if (confirmingStatus) {
    const isCancel = confirmingStatus === 'CANCELLED'
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs">
          <span className="font-medium text-amber-900">
            {isCancel ? 'Cancel appointment?' : 'Mark as no-show?'}
          </span>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => runTransition(confirmingStatus)}
            className="rounded-md bg-rose-600 px-2.5 py-1 font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-50"
          >
            Yes, {isCancel ? 'Cancel' : 'Mark No-Show'}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmingStatus(null)}
            className="rounded-md border border-border bg-white px-2.5 py-1 font-medium text-foreground hover:bg-slate-50"
          >
            Keep
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {mode === 'receptionist' && (
          <>
            {currentStatus === 'SCHEDULED' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => runTransition('CONFIRMED')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 disabled:opacity-50"
              >
                {pendingStatus === 'CONFIRMED' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Confirm
              </button>
            )}

            {(currentStatus === 'SCHEDULED' ||
              currentStatus === 'CONFIRMED') && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmingStatus('CANCELLED')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50"
                >
                  {pendingStatus === 'CANCELLED' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={isBusy || !hasArrived}
                  title={
                    hasArrived
                      ? 'Mark patient as no-show'
                      : `Available after ${formatISTTime(scheduledAt)} IST`
                  }
                  onClick={() => setConfirmingStatus('NO_SHOW')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50"
                >
                  {pendingStatus === 'NO_SHOW' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserX className="h-3.5 w-3.5" />
                  )}
                  No-Show
                </button>
              </>
            )}

            {currentStatus === 'IN_PROGRESS' && (
              <span className="text-xs text-amber-700 font-medium">
                In consultation
              </span>
            )}

            {(currentStatus === 'COMPLETED' ||
              currentStatus === 'CANCELLED' ||
              currentStatus === 'NO_SHOW') && (
              <span className="text-xs text-muted-foreground">
                No actions available
              </span>
            )}
          </>
        )}

        {mode === 'doctor' && (
          <>
            {(currentStatus === 'SCHEDULED' ||
              currentStatus === 'CONFIRMED') && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy || !hasArrived}
                  title={
                    hasArrived
                      ? 'Start consultation'
                      : `Available at ${formatISTTime(scheduledAt)} IST`
                  }
                  onClick={() => runTransition('IN_PROGRESS')}
                  className="premium-button inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  {pendingStatus === 'IN_PROGRESS' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  Start Consultation
                </button>

                {!hasArrived && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    Starts {formatISTTime(scheduledAt)}
                  </span>
                )}
              </div>
            )}

            {currentStatus === 'IN_PROGRESS' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => runTransition('COMPLETED')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                {pendingStatus === 'COMPLETED' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCheck className="h-3.5 w-3.5" />
                )}
                Complete Appointment
              </button>
            )}

            {(currentStatus === 'COMPLETED' ||
              currentStatus === 'CANCELLED' ||
              currentStatus === 'NO_SHOW') && (
              <span className="text-xs text-muted-foreground">
                No further actions
              </span>
            )}
          </>
        )}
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
