'use client'

import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowRightLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react'

import { transferPatientAction } from '@/lib/admissions/actions'
import type { ActiveWardOption } from '@/lib/admissions/queries'
import { formatLabel } from '@/lib/wards/utils'

type Props = {
  admissionId: string
  patientName: string
  currentWardName: string
  currentBedId: string
  currentBedNumber: string
  wards: ActiveWardOption[]
}

export function TransferPatientPanel({
  admissionId,
  patientName,
  currentWardName,
  currentBedId,
  currentBedNumber,
  wards,
}: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [targetWardId, setTargetWardId] = useState('')
  const [targetBedId, setTargetBedId] = useState('')
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const wardsWithAvailableTargets = useMemo(
    () =>
      wards
        .map((w) => ({
          ...w,
          eligibleBeds: w.available_beds.filter((b) => b.id !== currentBedId),
        }))
        .filter((w) => w.eligibleBeds.length > 0),
    [wards, currentBedId]
  )

  const selectedWard = useMemo(
    () => wardsWithAvailableTargets.find((w) => w.id === targetWardId) ?? null,
    [wardsWithAvailableTargets, targetWardId]
  )

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    if (!targetWardId || !targetBedId) {
      setError('Please select a destination ward and an available bed.')
      return
    }

    const formData = new FormData()
    formData.set('admission_id', admissionId)
    formData.set('target_ward_id', targetWardId)
    formData.set('target_bed_id', targetBedId)
    formData.set('transfer_reason', reason)

    setPending(true)
    setError(null)
    setSuccess(null)

    try {
      const res = await transferPatientAction(formData)
      if (res.error) {
        setError(res.error)
      } else {
        setSuccess('Patient transferred. Previous bed released automatically.')
        setOpen(false)
        setTargetWardId('')
        setTargetBedId('')
        setReason('')
        router.refresh()
      }
    } catch {
      setError('Transfer could not be confirmed. Please refresh and check.')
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
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100"
        >
          {open ? (
            <X className="h-3.5 w-3.5" />
          ) : (
            <ArrowRightLeft className="h-3.5 w-3.5" />
          )}
          {open ? 'Cancel Transfer' : 'Transfer Bed / Ward'}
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
        <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4">
          <p className="text-xs font-semibold text-sky-900">
            Transfer {patientName} from {currentWardName} (Bed {currentBedNumber}
            )
          </p>
          <p className="mt-0.5 text-[11px] text-sky-800">
            Marks the current admission TRANSFERRED, releases Bed{' '}
            {currentBedNumber}, and creates a new active admission atomically.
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

          {wardsWithAvailableTargets.length === 0 ? (
            <p className="mt-3 text-xs font-medium text-amber-800">
              No other AVAILABLE beds in active wards right now.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Destination Ward *
                  </label>
                  <select
                    required
                    value={targetWardId}
                    onChange={(e) => {
                      setTargetWardId(e.target.value)
                      setTargetBedId('')
                      setError(null)
                    }}
                    disabled={pending}
                    className="premium-input w-full border bg-white px-3 py-2 text-xs outline-none"
                  >
                    <option value="">Select active ward</option>
                    {wardsWithAvailableTargets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.eligibleBeds.length} available)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    Destination Bed (AVAILABLE only) *
                  </label>
                  <select
                    required
                    value={targetBedId}
                    onChange={(e) => {
                      setTargetBedId(e.target.value)
                      setError(null)
                    }}
                    disabled={pending || !selectedWard}
                    className="premium-input w-full border bg-white px-3 py-2 text-xs outline-none"
                  >
                    <option value="">
                      {selectedWard
                        ? 'Select available bed'
                        : 'Select ward first'}
                    </option>
                    {(selectedWard?.eligibleBeds ?? []).map((bed) => (
                      <option key={bed.id} value={bed.id}>
                        {bed.bed_number} ({formatLabel(bed.bed_type)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Transfer Reason (optional)
                </label>
                <input
                  type="text"
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  disabled={pending}
                  placeholder="e.g., Step-down from ICU to General Ward"
                  className="premium-input w-full border bg-white px-3 py-2 text-xs outline-none"
                />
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
                  disabled={pending || !targetWardId || !targetBedId}
                  className="premium-button inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                >
                  {pending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Transferring...
                    </>
                  ) : (
                    <>
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Confirm Transfer
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
