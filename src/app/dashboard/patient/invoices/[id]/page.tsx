import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { isBillingMockModeEnabled } from '@/lib/billing/repository'
import { getPatientPortalSummary } from '@/lib/patient-portal/queries'
import { getLivePatientPortalGate } from '@/lib/patient-portal/preview-queries'
import { getLivePatientPharmacyAndBillingData } from '@/lib/patient-portal/live-pharmacy-billing'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'
import { PrintReceiptButton } from '@/components/patient-portal/print-receipt-button'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Invoice Details' }

export default async function PatientInvoiceDetailPage(props: {
  params: Promise<{ id: string }>
}) {
  const { id } = await props.params
  await requirePageAuth('/dashboard/patient/invoices')

  if (isBillingMockModeEnabled()) {
    const gate = await getLivePatientPortalGate()
    return (
      <PatientUnavailableCard
        title="Invoice Details"
        description="View itemized hospital charges, paid amounts, and printable receipts."
        gate={gate}
        simulatorTab="invoices"
      />
    )
  }

  const [{ invoices }, patientSummary] = await Promise.all([
    getLivePatientPharmacyAndBillingData(),
    getPatientPortalSummary().catch(() => null),
  ])
  const invoice = invoices.find((i) => i.invoice_id === id)
  if (!invoice) {
    notFound()
  }
  const patientFullName = patientSummary?.full_name ?? null
  const patientMrn = patientSummary?.mrn ?? null

  return (
    <div className="space-y-6 animate-enter print:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href="/dashboard/patient/invoices"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to My Invoices
        </Link>
        <PrintReceiptButton />
      </div>

      <div className="premium-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-4">
          <div>
            {patientFullName && (
              <p className="text-base font-bold text-[#0F172A]">
                {patientFullName}
                {patientMrn && (
                  <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
                    ({patientMrn})
                  </span>
                )}
              </p>
            )}
            <h1 className="font-mono text-sm font-semibold text-slate-700">
              Invoice {invoice.invoice_number}
            </h1>
            <p className="text-xs text-muted-foreground">
              Issued {new Date(invoice.issued_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
            </p>
          </div>
          <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-[#0F766E]">
            {invoice.status}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Item</th>
                <th className="px-3 py-2 text-right font-semibold">Qty</th>
                <th className="px-3 py-2 text-right font-semibold">Unit Price</th>
                <th className="px-3 py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invoice.items.map((it) => (
                <tr key={it.id}>
                  <td className="px-3 py-2 font-medium text-[#0F172A]">{it.description}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{it.quantity}</td>
                  <td className="px-3 py-2 text-right tabular-nums">₹{Number(it.unit_price).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">₹{Number(it.total).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col items-end gap-1 border-t border-border pt-4 text-xs">
          <p>Subtotal: <strong>₹{Number(invoice.subtotal).toFixed(2)}</strong></p>
          <p>Discount: <strong>-₹{Number(invoice.discount).toFixed(2)}</strong></p>
          <p>Tax: <strong>₹{Number(invoice.tax).toFixed(2)}</strong></p>
          <p className="text-sm font-bold text-[#0F172A]">Total: ₹{Number(invoice.total).toFixed(2)}</p>
          <p className="text-emerald-700">Paid: ₹{Number(invoice.amount_paid).toFixed(2)}</p>
          <p className="text-[#DC2626] font-semibold">Balance Due: ₹{Number(invoice.outstanding_balance).toFixed(2)}</p>
        </div>

        {/* Recorded Payment Receipts */}
        <div className="border-t border-border pt-4 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Recorded Payments ({invoice.payments.length})
          </h2>
          {invoice.payments.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No payments recorded against this invoice yet.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {invoice.payments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#0F172A]">
                      {p.payment_method}
                    </span>
                    {p.reference_number && (
                      <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                        Ref: {p.reference_number}
                      </span>
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(p.paid_at).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                      })}{' '}
                      IST
                    </p>
                  </div>
                  <span className="font-bold tabular-nums text-emerald-700">
                    ₹{Number(p.amount).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
