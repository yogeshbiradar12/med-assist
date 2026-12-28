'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  XCircle,
} from 'lucide-react'

import type { AppointmentRequestStatus } from '@/types/database'
import {
  approveAppointmentRequestAction,
  rejectAppointmentRequestAction,
} from '@/lib/appointments/actions'
import { formatISTDateTime } from '@/lib/appointments/utils'

type Props = {
  requestId: string
  status: AppointmentRequestStatus
  reviewedByName: string | null
  reviewedAt: string | null
  rejectionReason: string | null
}

const QUICK_REJECTION_REASONS = [
  'Requested slot is no longer available. Please choose another time.',
  'Doctor is unavailable at the requested time. Please select another slot.',
  'Requested session has reached maximum capacity. Please choose another date.',
]

export function AppointmentRequestVerificationActions({
  requestId,
  status,
  reviewedByName,
  reviewedAt,
  rejectionReason,
}: Props) {
  const router = useRouter()
  const [showRejectBox, setShowRejectBox] = useState(false)
  const [reason, setReason] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [isPending, startTransition] = useTransition()

  if (status !== 'PENDING') {
    return (
      <div className="space-y-1 text-xs text-muted-foreground">
        <p className="font-medium text-[#0F172A]">
          {status === 'APPROVED' ? 'Approved & Confirmed' : 'Rejected'}
        </p>
        {reviewedByName && <p>By {reviewedByName}</p>}
        {reviewedAt && <p>{formatISTDateTime(reviewedAt)} IST</p>}
        {status === 'REJECTED' && rejectionReason && (
          <p className="mt-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] text-rose-900">
            {rejectionReason}
          </p>
        )}
      </div>
    )
  }

  function handleApprove() {
    setErrorMessage('')
    setSuccessMessage('')

    startTransition(async () => {
      const res = await approveAppointmentRequestAction(requestId)
      if (res.error) {
        setErrorMessage(res.error)
        return
      }
      setSuccessMessage('Approved & confirmed in doctor queue.')
      router.refresh()
    })
  }

  function handleRejectSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')

    if (reason.trim().length < 5) {
      setErrorMessage('Provide a rejection reason (at least 5 characters).')
      return
    }

    startTransition(async () => {
      const res = await rejectAppointmentRequestAction({
        requestId,
        rejectionReason: reason.trim(),
      })
      if (res.error) {
        setErrorMessage(res.error)
        return
      }
      setShowRejectBox(false)
      setReason('')
      setSuccessMessage('Request rejected and patient notified.')
      router.refresh()
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={handleApprove}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
        >
          {isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          Approve
        </button>

        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            setErrorMessage('')
            setShowRejectBox((prev) => !prev)
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100 disabled:opacity-50"
        >
          <XCircle className="h-3.5 w-3.5" />
          Reject
        </button>
      </div>

      {showRejectBox && (
        <form
          onSubmit={handleRejectSubmit}
          className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/60 p-3"
        >
          <p className="text-[11px] font-semibold text-rose-900">
            Rejection Reason (visible to patient) *
          </p>

          <div className="flex flex-wrap gap-1">
            {QUICK_REJECTION_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className="rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[10px] text-rose-800 hover:bg-rose-100"
              >
                {preset.split('.')[0]}
              </button>
            ))}
          </div>

          <textarea
            required
            minLength={5}
            maxLength={500}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain why this slot cannot be approved..."
            className="premium-input w-full border bg-white px-2.5 py-1.5 text-xs outline-none"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={isPending || reason.trim().length < 5}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {isPending && <Loader2 className="h-3 w-3 animate-spin" />}
              Confirm Reject
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setShowRejectBox(false)
                setReason('')
              }}
              className="rounded-lg border bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <p
          role="status"
          className="text-[11px] font-medium text-emerald-800"
        >
          {successMessage}
        </p>
      )}
    </div>
  )
}
