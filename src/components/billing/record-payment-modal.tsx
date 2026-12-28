'use client'

import { useState, useTransition } from 'react'
import { AlertCircle, CreditCard, Loader2, ShieldCheck, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { PaymentMethod } from '@/types/database'
import { recordPaymentAction } from '@/lib/billing/actions'
import type { InvoiceSummaryView } from '@/lib/billing/types'
import {
  formatINR,
  PAYMENT_METHOD_META,
  PAYMENT_METHODS,
} from '@/lib/billing/utils'

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `PAY-${crypto.randomUUID()}`
  }
  return `PAY-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`
}

export function RecordPaymentModal({
  payableInvoices,
  lockedInvoice,
  onClose,
  onSuccess,
}: {
  payableInvoices?: InvoiceSummaryView[]
  lockedInvoice?: InvoiceSummaryView
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const options = lockedInvoice ? [lockedInvoice] : (payableInvoices ?? [])
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(
    lockedInvoice?.id ?? options[0]?.id ?? ''
  )
  const selectedInvoice =
    options.find((i) => i.id === selectedInvoiceId) ?? null

  const [amount, setAmount] = useState(
    selectedInvoice ? String(selectedInvoice.outstanding_balance) : ''
  )
  const [method, setMethod] = useState<PaymentMethod>('UPI')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [idempotencyKey] = useState(createIdempotencyKey)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleInvoiceChange(nextId: string) {
    setSelectedInvoiceId(nextId)
    const found = options.find((i) => i.id === nextId)
    if (found) setAmount(String(found.outstanding_balance))
    setError(null)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!selectedInvoice) {
      setError('Select a payable invoice first.')
      return
    }

    startTransition(async () => {
      const res = await recordPaymentAction({
        invoice_id: selectedInvoice.id,
        amount: Number(amount),
        payment_method: method,
        reference_number: referenceNumber || null,
        notes: notes || null,
        idempotency_key: idempotencyKey,
      })

      if (!res.success || !res.data) {
        setError(res.error ?? 'Unable to record payment.')
        return
      }

      onSuccess(
        `Recorded ${formatINR(res.data.payment.amount)} (${res.data.payment.payment_method}) against ${res.data.invoice.invoice_number}. Status: ${res.data.invoice.status}.`
      )
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-payment-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl animate-enter">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F766E]/10 text-[#0F766E]">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="record-payment-title"
                className="text-base font-bold text-[#0F172A]"
              >
                Record Payment
              </h2>
              <p className="text-xs text-muted-foreground">
                Manual counter recording (no live payment gateway).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-[11px] text-sky-900">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
            <span>
              UPI, Card, and Bank Transfer options record manual receipts only.
              Never enter card numbers, CVV, banking passwords, or UPI PINs.
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>{error}</span>
            </div>
          )}

          {options.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No payable invoices with an outstanding balance are available.
            </p>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Invoice *
                </label>
                {lockedInvoice ? (
                  <div className="rounded-xl border border-border bg-slate-50 px-3 py-2 text-xs">
                    <p className="font-mono font-bold text-[#0F172A]">
                      {lockedInvoice.invoice_number} —{' '}
                      {lockedInvoice.patient_name}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      Outstanding:{' '}
                      <strong className="text-[#DC2626]">
                        {formatINR(lockedInvoice.outstanding_balance)}
                      </strong>{' '}
                      of {formatINR(lockedInvoice.total)}
                    </p>
                  </div>
                ) : (
                  <select
                    required
                    value={selectedInvoiceId}
                    onChange={(e) => handleInvoiceChange(e.target.value)}
                    className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                  >
                    {options.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoice_number} · {inv.patient_name} (Bal:{' '}
                        {formatINR(inv.outstanding_balance)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    max={selectedInvoice?.outstanding_balance ?? undefined}
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                  />
                  {selectedInvoice && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Max: {formatINR(selectedInvoice.outstanding_balance)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    Payment Method *
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                    className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_META[m].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Transaction / Receipt Reference (Optional)
                </label>
                <input
                  maxLength={120}
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g., UTR / Receipt # (never card/PIN)"
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isPending || options.length === 0}
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Payment
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
