'use client'

import Link from 'next/link'
import { ArrowLeft, CheckCircle2, Printer, Receipt } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InvoiceStatusBadge, PaymentMethodBadge } from '@/components/billing/billing-badges'
import type { PatientBillingInvoiceView } from '@/lib/billing/types'
import {
  formatBillingISTDate,
  formatBillingISTDateTime,
  formatINR,
} from '@/lib/billing/utils'
import type { PreviewFictionalPatientOption } from '@/lib/patient-portal/types'

export function PatientInvoiceDetailView({
  patient,
  invoice,
  backHref,
  backLabel,
  isPreview = true,
}: {
  patient: PreviewFictionalPatientOption
  invoice: PatientBillingInvoiceView
  backHref: string
  backLabel: string
  isPreview?: boolean
}) {
  return (
    <div className="space-y-6 animate-enter">
      {/* Top Bar (Hidden on Print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          {backLabel}
        </Link>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => window.print()}
        >
          <Printer className="h-4 w-4" />
          Print Invoice / Receipt
        </Button>
      </div>

      {/* Read-Only Printable Document */}
      <article className="premium-card overflow-hidden print:border-0 print:shadow-none">
        {/* Hospital Header */}
        <div className="border-b border-border bg-slate-50/80 p-6 print:bg-white">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Receipt className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
                <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">
                  MED ASSIST Hospital
                </h1>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Patient Hospital Invoice &amp; Payment Receipt (Read-Only)
              </p>
              {isPreview && (
                <p className="mt-1.5 inline-block rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                  Development Preview Document — Fictional Data
                </p>
              )}
            </div>

            <div className="sm:text-right">
              <div className="flex items-center gap-2 sm:justify-end">
                <span className="font-mono text-lg font-bold text-[#0F172A]">
                  {invoice.invoice_number}
                </span>
                <InvoiceStatusBadge status={invoice.status} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Issued: {formatBillingISTDateTime(invoice.issued_at)} IST
              </p>
              {invoice.due_date && (
                <p className="text-xs text-muted-foreground">
                  Due Date: {formatBillingISTDate(invoice.due_date)}
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-border bg-white p-3.5 text-xs">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Billed To
            </p>
            <p className="mt-0.5 font-bold text-[#0F172A]">
              {patient.full_name}
            </p>
            <p className="font-mono text-muted-foreground">
              MRN: {patient.mrn} · Patient ID: {patient.patient_id.slice(0, 8)}
            </p>
          </div>
        </div>

        {/* Itemized Charges */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-muted-foreground">
              <tr>
                <th className="px-6 py-3 font-semibold">Description</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 text-right font-semibold">Qty</th>
                <th className="px-4 py-3 text-right font-semibold">
                  Unit Price
                </th>
                <th className="px-6 py-3 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invoice.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-6 py-3.5">
                    <p className="font-semibold text-[#0F172A]">
                      {item.description}
                    </p>
                    {item.is_substituted && (
                      <span className="mt-0.5 inline-block rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                        Approved Generic Substitution
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-muted-foreground">
                    {item.category}
                  </td>
                  <td className="px-4 py-3.5 text-right tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-4 py-3.5 text-right tabular-nums">
                    {formatINR(item.unit_price)}
                  </td>
                  <td className="px-6 py-3.5 text-right font-semibold tabular-nums text-[#0F172A]">
                    {formatINR(item.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Financial Summary */}
        <div className="border-t border-border bg-slate-50/50 p-6">
          <div className="ml-auto max-w-xs space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="font-medium tabular-nums">
                {formatINR(invoice.subtotal)}
              </span>
            </div>
            {invoice.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span className="font-medium tabular-nums">
                  -{formatINR(invoice.discount)}
                </span>
              </div>
            )}
            {invoice.tax > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tax</span>
                <span className="font-medium tabular-nums">
                  {formatINR(invoice.tax)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-[#0F172A]">
              <span>Total Amount</span>
              <span className="tabular-nums">{formatINR(invoice.total)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Amount Paid</span>
              <span className="font-semibold tabular-nums">
                {formatINR(invoice.amount_paid)}
              </span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
              <span>Remaining Balance</span>
              <span
                className={`tabular-nums ${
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

        {/* Related Payment History */}
        <div className="border-t border-border p-6">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Payment History ({invoice.payments.length})
          </h2>
          {invoice.payments.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No payments have been recorded against this invoice yet. Payments
              are recorded exclusively by hospital billing staff.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-border rounded-xl border border-border">
              {invoice.payments.map((pmt) => (
                <div
                  key={pmt.id}
                  className="flex flex-col gap-1 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span className="font-bold tabular-nums text-[#0F172A]">
                      {formatINR(pmt.amount)}
                    </span>
                    <PaymentMethodBadge method={pmt.payment_method} />
                    {pmt.reference_number && (
                      <code className="font-mono text-[11px] text-muted-foreground">
                        Ref: {pmt.reference_number}
                      </code>
                    )}
                  </div>
                  <span className="text-muted-foreground">
                    {formatBillingISTDateTime(pmt.paid_at)} IST
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </article>
    </div>
  )
}
