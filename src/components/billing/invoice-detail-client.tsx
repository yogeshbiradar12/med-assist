'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2,
  CreditCard,
  Heart,
  Printer,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { InvoiceDetailView } from '@/lib/billing/types'
import {
  formatBillingISTDate,
  formatBillingISTDateTime,
  formatINR,
  isInvoicePayableStatus,
} from '@/lib/billing/utils'
import { InvoiceStatusBadge, PaymentMethodBadge } from './billing-badges'
import { RecordPaymentModal } from './record-payment-modal'

export function InvoiceDetailClient({ detail }: { detail: InvoiceDetailView }) {
  const router = useRouter()
  const [payOpen, setPayOpen] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  const { invoice, patient, items, payments } = detail
  const canRecordPayment =
    isInvoicePayableStatus(invoice.status) && invoice.outstanding_balance > 0

  return (
    <div className="space-y-6">
      {/* Screen-Only Action Bar */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-mono text-2xl font-bold text-[#0F172A]">
            {invoice.invoice_number}
          </h1>
          <InvoiceStatusBadge status={invoice.status} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => window.print()}
          >
            <Printer className="h-4 w-4" />
            Print Receipt
          </Button>
          {canRecordPayment && (
            <Button type="button" onClick={() => setPayOpen(true)}>
              <CreditCard className="h-4 w-4" />
              Record Payment
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="print:hidden flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Printable Invoice & Receipt Card */}
      <article className="premium-card print:shadow-none print:border-slate-300 overflow-hidden p-6 sm:p-8 space-y-6">
        {/* Hospital Header */}
        <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F766E] text-white">
                <Heart className="h-4 w-4" />
              </div>
              <div>
                <p className="text-lg font-bold tracking-tight text-[#0F172A]">
                  MED<span className="text-[#0F766E]">ASSIST</span> Hospital
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Billing &amp; Accounts Department · Academic MVP
                </p>
              </div>
            </div>
            <p className="mt-3 inline-block rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-amber-900">
              Development Preview Document — Fictional Data
            </p>
          </div>

          <div className="text-xs sm:text-right space-y-1">
            <p className="font-mono text-base font-bold text-[#0F172A]">
              {invoice.invoice_number}
            </p>
            <p className="text-muted-foreground">
              Issued: {formatBillingISTDateTime(invoice.created_at)} IST
            </p>
            {invoice.due_date && (
              <p className="text-muted-foreground">
                Due Date: {formatBillingISTDate(invoice.due_date)}
              </p>
            )}
            {invoice.source_reference && (
              <p className="font-mono text-[11px] text-[#0F766E]">
                Source: {invoice.source_reference}
              </p>
            )}
          </div>
        </div>

        {/* Patient & Summary Strip */}
        <div className="grid gap-4 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Billed To
            </p>
            <p className="text-sm font-bold text-[#0F172A]">
              {patient.full_name}
            </p>
            <p className="font-mono text-muted-foreground">{patient.mrn}</p>
            <p className="text-muted-foreground">{patient.phone}</p>
          </div>

          <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Account Summary
            </p>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Invoice Total</span>
              <span className="font-bold tabular-nums text-[#0F172A]">
                {formatINR(invoice.total)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Amount Paid</span>
              <span className="font-bold tabular-nums text-emerald-700">
                {formatINR(invoice.amount_paid)}
              </span>
            </div>
            <div className="flex justify-between border-t border-border pt-1.5">
              <span className="font-semibold text-[#0F172A]">
                Outstanding Balance
              </span>
              <span
                className={`font-bold tabular-nums ${
                  invoice.outstanding_balance > 0
                    ? 'text-[#DC2626]'
                    : 'text-emerald-700'
                }`}
              >
                {formatINR(invoice.outstanding_balance)}
              </span>
            </div>
          </div>
        </div>

        {/* Itemized Charges */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Description</th>
                <th className="px-3 py-3 font-semibold">Category</th>
                <th className="px-3 py-3 text-right font-semibold">Qty</th>
                <th className="px-3 py-3 text-right font-semibold">
                  Unit Price
                </th>
                <th className="px-3 py-3 text-right font-semibold">Discount</th>
                <th className="px-4 py-3 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#0F172A]">
                      {item.description}
                    </p>
                    {item.is_substituted && (
                      <p className="mt-0.5 text-[10px] font-semibold text-[#0F766E]">
                        Approved generic substitution · Billed at actual
                        dispensed batch price
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-muted-foreground">
                    {item.category}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatINR(item.unit_price)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                    {formatINR(item.discount)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#0F172A]">
                    {formatINR(item.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals Footer */}
        <div className="flex flex-col gap-4 border-t border-border pt-4 sm:flex-row sm:justify-between">
          <div className="max-w-md text-xs text-muted-foreground">
            {invoice.notes && (
              <p>
                <strong className="text-[#0F172A]">Notes:</strong>{' '}
                {invoice.notes}
              </p>
            )}
            <p className="mt-1">Created by: {invoice.created_by_name}</p>
          </div>

          <div className="w-full max-w-xs space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums">{formatINR(invoice.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Discount</span>
              <span className="tabular-nums text-emerald-700">
                − {formatINR(invoice.discount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax</span>
              <span className="tabular-nums">+ {formatINR(invoice.tax)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-[#0F172A]">
              <span>Grand Total</span>
              <span className="tabular-nums text-[#0F766E]">
                {formatINR(invoice.total)}
              </span>
            </div>
          </div>
        </div>

        {/* Payment History */}
        <div className="border-t border-border pt-5 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Payment History ({payments.length})
          </h2>
          {payments.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No payments recorded against this invoice yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Date &amp; Time (IST)</th>
                    <th className="px-3 py-2 font-semibold">Method</th>
                    <th className="px-3 py-2 font-semibold">Reference</th>
                    <th className="px-3 py-2 font-semibold">Recorded By</th>
                    <th className="px-3 py-2 text-right font-semibold">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {formatBillingISTDateTime(pay.paid_at)} IST
                      </td>
                      <td className="px-3 py-2.5">
                        <PaymentMethodBadge method={pay.payment_method} />
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {pay.reference_number ?? '—'}
                      </td>
                      <td className="px-3 py-2.5">{pay.received_by_name}</td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums text-emerald-700">
                        {formatINR(pay.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </article>

      {payOpen && (
        <RecordPaymentModal
          lockedInvoice={invoice}
          onClose={() => setPayOpen(false)}
          onSuccess={(msg) => {
            setPayOpen(false)
            setFeedback(msg)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
