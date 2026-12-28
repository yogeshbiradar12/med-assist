'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FlaskConical,
  Loader2,
  Lock,
  Save,
  UserRound,
} from 'lucide-react'

import type { LabResultDetail, LabResultStatus } from '@/types/database'
import { recordLabResultAction } from '@/lib/laboratory/actions'
import {
  formatLabISTDateTime,
  LAB_RESULT_STATUS_META,
  LAB_RESULT_STATUSES,
} from '@/lib/laboratory/utils'
import { LabResultStatusBadge } from './lab-badges'

type LabResultEntryCardProps = {
  result: LabResultDetail
  canRecord: boolean
}

export function LabResultEntryCard({
  result,
  canRecord,
}: LabResultEntryCardProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const isFinalized = Boolean(result.resulted_at)
  const isOrderEditable =
    result.order_status === 'PENDING' || result.order_status === 'IN_PROGRESS'
  const editable = canRecord && !isFinalized && isOrderEditable

  const [value, setValue] = useState(result.value ?? '')
  const [unit, setUnit] = useState(result.unit ?? result.catalog_unit ?? '')
  const [status, setStatus] = useState<LabResultStatus | ''>(
    result.value && result.status ? result.status : ''
  )
  const [notes, setNotes] = useState(result.notes ?? '')
  const [confirmFinalize, setConfirmFinalize] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  function submitResult(finalize: boolean) {
    setErrorMessage('')
    setSuccessMessage('')

    if (!value.trim()) {
      setErrorMessage('Enter the recorded test result value before saving.')
      return
    }

    if (!status) {
      setErrorMessage(
        'Select a result classification (Normal, Abnormal, or Critical) before saving.'
      )
      return
    }

    const formData = new FormData()
    formData.set('lab_result_id', result.result_id)
    formData.set('lab_order_id', result.lab_order_id)
    formData.set('encounter_id', result.encounter_id)
    formData.set('value', value.trim())
    formData.set('unit', unit.trim())
    formData.set('status', status)
    formData.set('notes', notes.trim())
    formData.set('finalize', finalize ? 'true' : 'false')

    startTransition(async () => {
      const res = await recordLabResultAction(formData)
      if (res.error) {
        setErrorMessage(res.error)
        setConfirmFinalize(false)
        return
      }

      setConfirmFinalize(false)
      setSuccessMessage(
        finalize
          ? `Result finalized for ${result.test_name}.`
          : `Draft saved for ${result.test_name}.`
      )
      router.refresh()
    })
  }

  return (
    <div className="rounded-xl border border-border bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <FlaskConical className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                {result.test_name}
              </h3>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                {result.test_code}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {result.test_category}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Catalog Reference:{' '}
              <strong className="text-foreground">
                {result.catalog_normal_range || 'Not specified in catalog'}
              </strong>
              {result.catalog_unit ? ` (${result.catalog_unit})` : ''}
            </p>
          </div>
        </div>

        <LabResultStatusBadge
          status={result.status}
          isFinalized={isFinalized}
          hasDraftValue={Boolean(result.value)}
        />
      </div>

      {isFinalized ? (
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#0F172A]">
              {result.value}{' '}
              {result.unit ? (
                <span className="font-normal text-slate-600">{result.unit}</span>
              ) : null}
            </p>
            <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
              <Lock className="h-3.5 w-3.5" />
              Finalized &amp; Locked
            </span>
          </div>
          {result.notes?.trim() && (
            <p className="whitespace-pre-wrap text-slate-700">
              <strong>Observations:</strong> {result.notes}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground pt-1">
            {result.resulted_at && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatLabISTDateTime(result.resulted_at)} IST
              </span>
            )}
            {result.interpreted_by_name && (
              <span className="inline-flex items-center gap-1">
                <UserRound className="h-3 w-3" />
                Verified by {result.interpreted_by_name}
              </span>
            )}
          </div>
        </div>
      ) : editable ? (
        <div className="space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="space-y-1 sm:col-span-5">
              <label
                htmlFor={`val-${result.result_id}`}
                className="block text-xs font-medium text-[#0F172A]"
              >
                Recorded Result Value *
              </label>
              <input
                id={`val-${result.result_id}`}
                type="text"
                maxLength={500}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value)
                  setErrorMessage('')
                }}
                disabled={isPending}
                placeholder="Enter observed value (abnormal values accepted)"
                className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-3">
              <label
                htmlFor={`unit-${result.result_id}`}
                className="block text-xs font-medium text-[#0F172A]"
              >
                Unit
              </label>
              <input
                id={`unit-${result.result_id}`}
                type="text"
                maxLength={50}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                disabled={isPending}
                placeholder="e.g. mg/dL, %"
                className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-4">
              <label
                htmlFor={`status-${result.result_id}`}
                className="block text-xs font-medium text-[#0F172A]"
              >
                Result Classification *
              </label>
              <select
                id={`status-${result.result_id}`}
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as LabResultStatus | '')
                  setErrorMessage('')
                }}
                disabled={isPending}
                className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
              >
                <option value="">Select classification...</option>
                {LAB_RESULT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {LAB_RESULT_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor={`notes-${result.result_id}`}
              className="block text-xs font-medium text-[#0F172A]"
            >
              Laboratory Observations (Optional)
            </label>
            <textarea
              id={`notes-${result.result_id}`}
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isPending}
              placeholder="Sample condition, methodology notes, or laboratory observations..."
              className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
            />
          </div>

          {confirmFinalize ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              <span>
                Finalizing locks this result permanently and publishes it to the
                ordering doctor. Continue?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setConfirmFinalize(false)}
                  className="premium-button-outline px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => submitResult(true)}
                  className="premium-button inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-50"
                >
                  {isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Confirm Finalize
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => submitResult(false)}
                className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Draft
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  if (!value.trim()) {
                    setErrorMessage(
                      'Enter the recorded test result value before finalizing.'
                    )
                    return
                  }
                  if (!status) {
                    setErrorMessage(
                      'Select a result classification (Normal, Abnormal, or Critical) before finalizing.'
                    )
                    return
                  }
                  setErrorMessage('')
                  setConfirmFinalize(true)
                }}
                className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Finalize Result
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs italic text-muted-foreground">
          {result.order_status === 'CANCELLED'
            ? 'Order cancelled — result entry disabled.'
            : 'Read-only view — only authorized laboratory staff can record and finalize results.'}
        </p>
      )}
    </div>
  )
}
