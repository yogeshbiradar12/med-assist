'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  LogOut,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react'

import { dischargePatientAction } from '@/lib/admissions/actions'

type Props = {
  admissionId: string
  patientName: string
  wardName: string
  bedNumber: string
}

export function DischargePatientPanel({
  admissionId,
  patientName,
  wardName,
  bedNumber,
}: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [summary, setSummary] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    if (summary.trim().length < 5) {
      setError('Please enter a clinical discharge summary (at least 5 characters).')
      return
    }

    const formData = new FormData()
    formData.set('admission_id', admissionId)
    formData.set('discharge_summary', summary)

    setPending(true)
    setError(null)
    setSuccess(null)

    try {
      const res = await dischargePatientAction(formData)
      if (res.error) {
        setError(res.error)
      } else {
        setSuccess('Patient discharged. Allocated bed released to AVAILABLE.')
        setOpen(false)
        setSummary('')
        router.refresh()
      }
    } catch {
      setError('Discharge could not be confirmed. Please refresh and check.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => !prev)
            setError(null)
            setSuccess(null)
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
        >
          {open ? (
            <X className="h-3.5 w-3.5" />
          ) : (
            <LogOut className="h-3.5 w-3.5" />
          )}
          {open ? 'Cancel Discharge' : 'Discharge Patient'}
        </button>

        {success && !open && (
          <span
            role="status"
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {success}
          </span>
        )}
      </div>

      {open && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <p className="text-xs font-semibold text-emerald-950">
            Clinical Discharge — {patientName}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-800">
            Records discharge summary and timestamp, closes this admission as
            DISCHARGED, and automatically releases {wardName} · Bed {bedNumber}.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">
                Discharge Summary *
              </label>
              <textarea
                required
                minLength={5}
                maxLength={2000}
                rows={3}
                value={summary}
                onChange={(e) => {
                  setSummary(e.target.value)
                  setError(null)
                }}
                disabled={pending}
                placeholder="Summarize clinical course, condition at discharge, and follow-up instructions..."
                className="premium-input w-full border bg-white px-3 py-2 text-xs outline-none"
              />
              <p className="mt-1 text-right text-[11px] text-muted-foreground">
                {summary.length} / 2000
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setOpen(false)}
                className="premium-button-outline px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
              >
                {pending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Discharging...
                  </>
                ) : (
                  <>
                    <LogOut className="h-3.5 w-3.5" />
                    Confirm Clinical Discharge
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
