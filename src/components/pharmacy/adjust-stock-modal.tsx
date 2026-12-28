'use client'

import { useEffect, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Loader2,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { StockTransactionType } from '@/types/database'
import { adjustStockAction } from '@/lib/pharmacy/actions'
import type { InventoryBatchWithDetails } from '@/lib/pharmacy/types'
import { computeSignedStockQuantity } from '@/lib/pharmacy/utils'
import {
  adjustStockSchema,
  validateNonNegativeStock,
} from '@/lib/pharmacy/validations'
import { ExpiryStatusBadge } from './pharmacy-badges'

type AdjustStockModalProps = {
  batch: InventoryBatchWithDetails
  onClose: () => void
  onSuccess: (message: string) => void
}

export function AdjustStockModal({
  batch,
  onClose,
  onSuccess,
}: AdjustStockModalProps) {
  const isExpired = batch.expiry_status === 'EXPIRED'

  const [transactionType, setTransactionType] = useState<StockTransactionType>(
    isExpired ? 'EXPIRED' : 'ADJUSTMENT'
  )
  const [quantityInput, setQuantityInput] = useState('')
  const [notes, setNotes] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, onClose])

  const parsedNum = Number(quantityInput)
  const hasValidInt =
    quantityInput.trim() !== '' &&
    Number.isFinite(parsedNum) &&
    Number.isInteger(parsedNum) &&
    parsedNum !== 0

  const signedDelta = hasValidInt
    ? computeSignedStockQuantity(transactionType, parsedNum)
    : null

  const stockCheck =
    signedDelta !== null
      ? validateNonNegativeStock(batch.quantity, signedDelta)
      : null

  const isReduction = signedDelta !== null && signedDelta < 0

  function validateClientPayload() {
    setFieldErrors({})
    setSubmitError(null)

    const parsed = adjustStockSchema.safeParse({
      medicine_id: batch.medicine_id,
      batch_id: batch.id,
      transaction_type: transactionType,
      quantity: quantityInput,
      notes,
    })

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0]
        if (typeof key === 'string' && !nextErrors[key]) {
          nextErrors[key] = issue.message
        }
      }
      setFieldErrors(nextErrors)
      setSubmitError(
        parsed.error.issues[0]?.message ?? 'Please check the highlighted fields.'
      )
      return null
    }

    if (transactionType === 'OUT' && isExpired) {
      setSubmitError(
        'Cannot issue stock from an expired batch. Use Expired Write-Off instead.'
      )
      return null
    }

    if (transactionType === 'EXPIRED' && !isExpired) {
      setSubmitError(
        'Expired write-offs can only be applied to batches that have already expired (IST).'
      )
      return null
    }

    const delta = computeSignedStockQuantity(
      parsed.data.transaction_type,
      parsed.data.quantity
    )
    const check = validateNonNegativeStock(batch.quantity, delta)
    if (!check.valid) {
      setFieldErrors({
        quantity: `Insufficient stock. Available: ${batch.quantity} ${batch.medicine_unit}.`,
      })
      setSubmitError(
        `Adjustment would result in negative stock (${check.resultingQuantity}).`
      )
      return null
    }

    return { validated: parsed.data, delta, resultingQty: check.resultingQuantity }
  }

  async function executeAdjustment() {
    const validated = validateClientPayload()
    if (!validated) {
      setPendingConfirm(false)
      return
    }

    setIsSubmitting(true)
    try {
      const result = await adjustStockAction(validated.validated)
      if (!result.success) {
        if (result.fieldErrors) setFieldErrors(result.fieldErrors)
        setSubmitError(
          result.error ?? 'Unable to apply stock adjustment. Please try again.'
        )
        setPendingConfirm(false)
        return
      }

      const updatedBatch = result.data?.batch
      onSuccess(
        updatedBatch
          ? `Adjusted batch ${updatedBatch.batch_number} (${validated.delta > 0 ? `+${validated.delta}` : validated.delta} ${updatedBatch.medicine_unit}). New quantity: ${updatedBatch.quantity}.`
          : 'Stock adjustment recorded successfully.'
      )
    } catch {
      setSubmitError('A network or server error occurred. Please try again.')
      setPendingConfirm(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validated = validateClientPayload()
    if (!validated) return

    // Require explicit confirmation before applying stock reductions
    if (validated.delta < 0 && !pendingConfirm) {
      setPendingConfirm(true)
      return
    }

    void executeAdjustment()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adjust-stock-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose()
        }
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card shadow-xl animate-enter">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="adjust-stock-title"
                className="text-base font-bold text-[#0F172A]"
              >
                Adjust Batch Stock
              </h2>
              <p className="text-xs text-muted-foreground">
                Record inventory corrections, returns, or expired write-offs.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close stock adjustment modal"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} noValidate className="space-y-4 p-6">
          {/* Batch Summary Box */}
          <div className="rounded-xl border border-border bg-slate-50/80 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-[#0F172A]">
                  {batch.medicine_name}
                  {batch.medicine_strength ? ` · ${batch.medicine_strength}` : ''}
                </p>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                  Batch: {batch.batch_number}
                </p>
              </div>
              <ExpiryStatusBadge
                status={batch.expiry_status}
                daysUntilExpiry={batch.days_until_expiry}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
              <span className="text-muted-foreground">Current Quantity:</span>
              <span className="font-bold tabular-nums text-[#0F172A]">
                {batch.quantity} {batch.medicine_unit}
              </span>
            </div>
          </div>

          {/* Dispensing Boundary Notice */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
            Prescription dispensing is handled separately in the Dispensing
            Queue. Do not use manual stock adjustments as a substitute for
            dispensing patient prescriptions.
          </div>

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <span>{submitError}</span>
            </div>
          )}

          {!pendingConfirm ? (
            <>
              {/* Transaction Type */}
              <div>
                <label
                  htmlFor="adj-type"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Transaction Type <span className="text-[#DC2626]">*</span>
                </label>
                <select
                  id="adj-type"
                  value={transactionType}
                  onChange={(e) => {
                    setTransactionType(e.target.value as StockTransactionType)
                    setSubmitError(null)
                    setFieldErrors({})
                  }}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                >
                  <option value="ADJUSTMENT">
                    Adjustment (Cycle Count +/- Signed Quantity)
                  </option>
                  <option value="RETURN">
                    Return (Ward / Supplier Return — Adds Stock)
                  </option>
                  <option value="IN">
                    Stock In (Manual Addition — Adds Stock)
                  </option>
                  <option value="OUT" disabled={isExpired}>
                    Stock Out (Manual Non-Rx Issue — Reduces Stock
                    {isExpired ? ' · Blocked for Expired Batch' : ''})
                  </option>
                  <option value="EXPIRED" disabled={!isExpired}>
                    Expired Write-Off (Reduces Stock
                    {!isExpired ? ' · Expired Batches Only' : ''})
                  </option>
                </select>
              </div>

              {/* Quantity */}
              <div>
                <label
                  htmlFor="adj-qty"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Quantity ({batch.medicine_unit}){' '}
                  <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="adj-qty"
                  type="number"
                  step={1}
                  min={transactionType === 'ADJUSTMENT' ? undefined : 1}
                  required
                  value={quantityInput}
                  onChange={(e) => {
                    setQuantityInput(e.target.value)
                    setSubmitError(null)
                    if (fieldErrors.quantity) {
                      setFieldErrors((prev) => {
                        const next = { ...prev }
                        delete next.quantity
                        return next
                      })
                    }
                  }}
                  placeholder={
                    transactionType === 'ADJUSTMENT'
                      ? 'e.g., -5 to deduct or 5 to add'
                      : 'Enter positive whole number'
                  }
                  aria-invalid={Boolean(fieldErrors.quantity)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.quantity ? (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.quantity}
                  </p>
                ) : (
                  stockCheck &&
                  signedDelta !== null && (
                    <p
                      className={`mt-1.5 text-xs font-medium ${
                        stockCheck.valid ? 'text-muted-foreground' : 'text-[#DC2626]'
                      }`}
                    >
                      Resulting batch quantity:{' '}
                      <span className="font-bold tabular-nums">
                        {stockCheck.resultingQuantity} {batch.medicine_unit}
                      </span>{' '}
                      ({signedDelta > 0 ? `+${signedDelta}` : signedDelta})
                      {!stockCheck.valid && ' — negative stock is not permitted'}
                    </p>
                  )
                )}
              </div>

              {/* Reason / Notes */}
              <div>
                <label
                  htmlFor="adj-notes"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Reason / Audit Notes <span className="text-[#DC2626]">*</span>
                </label>
                <textarea
                  id="adj-notes"
                  rows={3}
                  required
                  maxLength={500}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value)
                    setSubmitError(null)
                    if (fieldErrors.notes) {
                      setFieldErrors((prev) => {
                        const next = { ...prev }
                        delete next.notes
                        return next
                      })
                    }
                  }}
                  placeholder="Explain why this adjustment is being recorded (e.g., physical cycle count variance, damaged vial, expired quarantine disposal)..."
                  aria-invalid={Boolean(fieldErrors.notes)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.notes && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.notes}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={isReduction ? 'emergency' : 'default'}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : isReduction ? (
                    'Review Stock Reduction'
                  ) : (
                    'Apply Adjustment'
                  )}
                </Button>
              </div>
            </>
          ) : (
            /* Confirmation Step for Stock Reductions */
            <div className="space-y-4">
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 text-xs text-red-900">
                    <p className="text-sm font-bold">
                      Confirm Stock Reduction
                    </p>
                    <p>
                      You are about to reduce{' '}
                      <span className="font-semibold">
                        {batch.medicine_name}
                      </span>{' '}
                      (Batch{' '}
                      <span className="font-mono font-semibold">
                        {batch.batch_number}
                      </span>
                      ) by{' '}
                      <span className="font-bold">
                        {Math.abs(signedDelta ?? 0)} {batch.medicine_unit}
                      </span>
                      .
                    </p>
                    <p>
                      Quantity will change from{' '}
                      <span className="font-bold tabular-nums">
                        {batch.quantity}
                      </span>{' '}
                      to{' '}
                      <span className="font-bold tabular-nums">
                        {stockCheck?.resultingQuantity}
                      </span>{' '}
                      ({transactionType}).
                    </p>
                    <p className="pt-1 text-red-800">
                      <span className="font-semibold">Reason:</span>{' '}
                      {notes.trim()}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => setPendingConfirm(false)}
                >
                  Back to Edit
                </Button>
                <Button
                  type="submit"
                  variant="emergency"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Applying...
                    </>
                  ) : (
                    'Confirm Reduction'
                  )}
                </Button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
