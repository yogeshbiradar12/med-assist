'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  Receipt,
  ShieldCheck,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  completePrescriptionHandoverAction,
  generatePharmacyDispensingInvoiceAction,
  recordPharmacyCounterPaymentAction,
  verifyPrescriptionCollectionOtpAction,
} from '@/lib/pharmacy/actions'
import { formatINRCurrency, formatPharmacyISTDateTime } from '@/lib/pharmacy/utils'

export type PharmacistPrescriptionInvoiceSnapshot = {
  prescription_id: string
  invoice: {
    invoice_id: string
    invoice_number: string
    status: string
    subtotal: number
    discount: number
    tax: number
    total: number
    amount_paid: number
    outstanding_balance: number
    payment_count: number
    issued_at: string
  } | null
  collection: {
    otp_verified_at?: string | null
    otp_verified_collector_type?: 'PATIENT' | 'AUTHORIZED_ATTENDANT' | null
    otp_verified_collector_name?: string | null
    collected_at: string | null
    collected_by_type: 'PATIENT' | 'AUTHORIZED_ATTENDANT' | null
    collected_by_name: string | null
    authorized_attendant_name?: string | null
  }
}

export function PharmacistCollectionInvoiceCard({
  prescriptionId,
  patientName,
  attendantName,
  canCollect,
  snapshot,
}: {
  prescriptionId: string
  patientName: string
  attendantName?: string | null
  canCollect: boolean
  snapshot: PharmacistPrescriptionInvoiceSnapshot | null
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [collectorType, setCollectorType] = useState<
    'PATIENT' | 'AUTHORIZED_ATTENDANT'
  >('PATIENT')
  const [collectorName, setCollectorName] = useState(patientName)
  const [otpCode, setOtpCode] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD'>(
    'UPI'
  )
  const [paymentAmount, setPaymentAmount] = useState(
    snapshot?.invoice
      ? String(Number(snapshot.invoice.outstanding_balance).toFixed(2))
      : ''
  )
  const [paymentRef, setPaymentRef] = useState('')
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  if (!snapshot) return null

  const { invoice, collection } = snapshot
  const isCollected = Boolean(collection.collected_at)
  const isOtpVerified = Boolean(collection.otp_verified_at) || isCollected
  const isFullyPaid = Boolean(
    invoice &&
      invoice.status === 'PAID' &&
      Number(invoice.outstanding_balance) <= 0
  )
  const authorizedAttendant =
    collection.authorized_attendant_name ?? attendantName ?? null

  function handleGenerateInvoice() {
    setFeedback(null)
    startTransition(async () => {
      const res = await generatePharmacyDispensingInvoiceAction(prescriptionId)
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to generate medicine invoice.',
        })
        return
      }
      setFeedback({
        type: 'success',
        message:
          'Medicine invoice generated. You can now verify the patient collection OTP.',
      })
      router.refresh()
    })
  }

  function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault()
    setFeedback(null)
    startTransition(async () => {
      const res = await verifyPrescriptionCollectionOtpAction({
        prescription_id: prescriptionId,
        otp_code: otpCode.trim(),
        collector_type: collectorType,
        collector_name: collectorName.trim() || patientName,
      })
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'OTP verification failed.',
        })
        return
      }
      setOtpCode('')
      setFeedback({
        type: 'success',
        message:
          'OTP verified. Once full payment is confirmed, click Confirm Physical Handover.',
      })
      router.refresh()
    })
  }

  function handleRecordCounterPayment(e: React.FormEvent) {
    e.preventDefault()
    if (!invoice) return
    setFeedback(null)
    const parsedAmt = Number(paymentAmount)
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setFeedback({
        type: 'error',
        message: 'Enter a valid positive payment amount.',
      })
      return
    }
    startTransition(async () => {
      const res = await recordPharmacyCounterPaymentAction({
        prescription_id: prescriptionId,
        invoice_id: invoice.invoice_id,
        amount: parsedAmt,
        payment_method: paymentMethod,
        reference_number: paymentRef.trim() || null,
        notes: 'Recorded at hospital pharmacy counter after OTP verification',
      })
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to record counter payment.',
        })
        return
      }
      setPaymentRef('')
      setFeedback({
        type: 'success',
        message:
          res.data && res.data.outstanding_balance <= 0
            ? 'Full counter payment recorded. You can now confirm physical medicine handover.'
            : `Counter payment recorded. Remaining balance: ${formatINRCurrency(res.data?.outstanding_balance ?? 0)}.`,
      })
      router.refresh()
    })
  }

  function handleCompleteHandover() {
    setFeedback(null)
    startTransition(async () => {
      const res = await completePrescriptionHandoverAction(prescriptionId)
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to complete physical handover.',
        })
        return
      }
      setFeedback({
        type: 'success',
        message: 'Physical medicine handover recorded.',
      })
      router.refresh()
    })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Authoritative Pharmacy Invoice (Read-Only for Pharmacist) */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Linked Hospital Invoice (Read-Only)
            </h2>
          </div>
          {invoice ? (
            <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
              {invoice.status}
            </span>
          ) : (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              Awaiting Billing
            </span>
          )}
        </div>

        {invoice ? (
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <p className="text-muted-foreground">Invoice Number</p>
              <p className="font-mono font-semibold text-[#0F172A]">
                {invoice.invoice_number}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Total Billed</p>
              <p className="font-bold tabular-nums text-[#0F172A]">
                {formatINRCurrency(Number(invoice.total))}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Amount Paid</p>
              <p className="font-semibold tabular-nums text-emerald-700">
                {formatINRCurrency(Number(invoice.amount_paid))} (
                {invoice.payment_count}{' '}
                {invoice.payment_count === 1 ? 'payment' : 'payments'})
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Balance Due</p>
              <p className="font-semibold tabular-nums text-[#DC2626]">
                {formatINRCurrency(Number(invoice.outstanding_balance))}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              {canCollect
                ? 'Dispensing is complete. Generate the authoritative medicine invoice directly here to unlock OTP verification and counter payment.'
                : 'Complete dispensing above first to generate the hospital medicine invoice.'}
            </p>
            {canCollect && (
              <Button
                type="button"
                size="sm"
                className="w-full"
                disabled={isPending}
                onClick={handleGenerateInvoice}
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                    Generate Medicine Invoice
                  </>
                )}
              </Button>
            )}
          </div>
        )}
      </section>

      {/* Hospital Pharmacy Counter Collection OTP Verification */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Counter Collection OTP Verification
            </h2>
          </div>
          {isCollected ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Physically Handed Over
            </span>
          ) : !canCollect ? (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
              Awaiting Dispensing Completion
            </span>
          ) : !invoice ? (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
              Awaiting Billing Invoice
            </span>
          ) : isOtpVerified && isFullyPaid ? (
            <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
              OTP Verified · Paid · Ready for Handover
            </span>
          ) : isOtpVerified ? (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
              OTP Verified · Awaiting Full Payment
            </span>
          ) : (
            <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
              Step 1: Verify Collection OTP
            </span>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
          <p className="font-semibold text-[#0F172A]">
            Patient: <span className="text-[#0F766E]">{patientName}</span>
          </p>
          {collection.authorized_attendant_name && (
            <p className="mt-0.5 text-[11px] text-slate-700">
              Patient-Authorized Attendant:{' '}
              <strong>{collection.authorized_attendant_name}</strong>
            </p>
          )}
        </div>

        {feedback && (
          <p
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`rounded-lg px-3 py-2 text-xs ${
              feedback.type === 'error'
                ? 'border border-red-200 bg-red-50 text-red-800'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {feedback.message}
          </p>
        )}

        {isCollected ? (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">
                Physically Handed Over (OTP Verified &amp; Paid) to{' '}
                {collection.collected_by_type === 'AUTHORIZED_ATTENDANT'
                  ? 'Authorized Attendant'
                  : 'Patient'}
                {collection.collected_by_name
                  ? ` (${collection.collected_by_name})`
                  : ''}
              </p>
              {collection.collected_at && (
                <p className="mt-0.5 text-[11px] text-emerald-800">
                  {formatPharmacyISTDateTime(collection.collected_at)} IST
                </p>
              )}
            </div>
          </div>
        ) : !canCollect ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <strong>Next Action:</strong> Click{' '}
            <strong>Confirm Complete Dispensing</strong> above to deduct FEFO
            stock. OTP verification unlocks after dispensing and billing invoice
            generation.
          </p>
        ) : !invoice ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            <strong>Next Action:</strong> Click{' '}
            <strong>Generate Medicine Invoice</strong> in the Linked Hospital
            Invoice card on the left to unlock OTP verification.
          </p>
        ) : isOtpVerified ? (
          <div className="space-y-2.5">
            <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 text-xs text-teal-950">
              <p className="font-semibold">
                Step 1 Complete: OTP Verified for{' '}
                {collection.otp_verified_collector_type ===
                'AUTHORIZED_ATTENDANT'
                  ? 'Authorized Attendant'
                  : 'Patient'}
                {collection.otp_verified_collector_name
                  ? ` (${collection.otp_verified_collector_name})`
                  : ''}
              </p>
              {collection.otp_verified_at && (
                <p className="mt-0.5 text-[11px] text-teal-800">
                  Verified {formatPharmacyISTDateTime(collection.otp_verified_at)}{' '}
                  IST
                </p>
              )}
            </div>

            {!isFullyPaid ? (
              <form
                onSubmit={handleRecordCounterPayment}
                className="space-y-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-amber-950">
                  <p className="font-semibold">
                    Step 2: Record Counter Payment ({invoice.invoice_number})
                  </p>
                  <span className="font-bold tabular-nums text-[#DC2626]">
                    Due:{' '}
                    {formatINRCurrency(Number(invoice.outstanding_balance))}
                  </span>
                </div>
                <p className="text-[11px] text-amber-900">
                  Total: {formatINRCurrency(Number(invoice.total))} · Paid:{' '}
                  {formatINRCurrency(Number(invoice.amount_paid))} · Recorded
                  counter receipt (not an online payment gateway).
                </p>

                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(
                        e.target.value as 'CASH' | 'UPI' | 'CARD'
                      )
                    }
                    aria-label="Payment method"
                    className="premium-input border border-amber-300 bg-white px-2.5 py-1.5 text-xs outline-none"
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="CARD">Card</option>
                  </select>

                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={Number(invoice.outstanding_balance)}
                    required
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    aria-label="Payment amount"
                    className="premium-input border border-amber-300 bg-white px-2.5 py-1.5 text-xs tabular-nums outline-none"
                  />

                  <input
                    type="text"
                    maxLength={80}
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="Ref # (optional)"
                    aria-label="Payment reference"
                    className="premium-input border border-amber-300 bg-white px-2.5 py-1.5 text-xs outline-none"
                  />
                </div>

                <Button
                  type="submit"
                  size="sm"
                  className="w-full"
                  disabled={isPending}
                >
                  {isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <>
                      <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                      Record Counter Payment
                    </>
                  )}
                </Button>
              </form>
            ) : (
              <Button
                type="button"
                size="sm"
                className="w-full"
                disabled={isPending}
                onClick={handleCompleteHandover}
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Step 3: Confirm Physical Medicine Handover
                  </>
                )}
              </Button>
            )}
          </div>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-2.5">

            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={collectorType}
                onChange={(e) => {
                  const next = e.target.value as
                    | 'PATIENT'
                    | 'AUTHORIZED_ATTENDANT'
                  setCollectorType(next)
                  setCollectorName(
                    next === 'AUTHORIZED_ATTENDANT'
                      ? (authorizedAttendant ?? '')
                      : patientName
                  )
                }}
                aria-label="Collector type"
                className="premium-input border border-input bg-background px-2.5 py-1.5 text-xs outline-none"
              >
                <option value="PATIENT">Patient</option>
                <option value="AUTHORIZED_ATTENDANT">
                  Authorized Attendant
                </option>
              </select>

              <input
                type="text"
                maxLength={120}
                value={collectorName}
                onChange={(e) => setCollectorName(e.target.value)}
                placeholder="Collector full name"
                className="premium-input border border-input bg-background px-2.5 py-1.5 text-xs outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) =>
                  setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="Enter 6-digit OTP"
                aria-label="6-digit collection OTP"
                className="premium-input flex-1 border border-input bg-background px-3 py-1.5 font-mono text-sm tracking-widest outline-none"
              />
              <Button
                type="submit"
                size="sm"
                disabled={isPending || otpCode.length !== 6}
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  'Verify OTP'
                )}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
