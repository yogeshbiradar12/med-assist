import Link from 'next/link'
import { Suspense } from 'react'
import { CreditCard } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { isBillingMockModeEnabled } from '@/lib/billing/repository'
import { getLivePatientPortalGate } from '@/lib/patient-portal/preview-queries'
import { getLivePatientPharmacyAndBillingData } from '@/lib/patient-portal/live-pharmacy-billing'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'My Payment History' }

export default function PatientPaymentsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="h-44 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <PatientPaymentsContent />
    </Suspense>
  )
}

async function PatientPaymentsContent() {
  await requirePageAuth('/dashboard/patient/payments')

  if (isBillingMockModeEnabled()) {
    const gate = await getLivePatientPortalGate()
    return (
      <PatientUnavailableCard
        title="My Payment History"
        description="View recorded hospital payments, payment methods, dates, and printable receipts."
        gate={gate}
        simulatorTab="payments"
      />
    )
  }

  const { invoices } = await getLivePatientPharmacyAndBillingData()
  const payments = invoices
    .flatMap((inv) =>
      inv.payments.map((p) => ({
        ...p,
        invoice_id: inv.invoice_id,
        invoice_number: inv.invoice_number,
      }))
    )
    .sort((a, b) => b.paid_at.localeCompare(a.paid_at))

  return (
    <div className="space-y-6 animate-enter">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          My Payment History
        </h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Recorded hospital counter and billing payments linked to your invoices.
        </p>
      </div>

      {payments.length === 0 ? (
        <div className="premium-card p-8 text-center text-sm text-muted-foreground">
          No recorded payments found for your account.
        </div>
      ) : (
        <div className="premium-card divide-y divide-border overflow-hidden">
          {payments.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs">
              <div className="flex items-center gap-3">
                <CreditCard className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                <div>
                  <Link
                    href={`/dashboard/patient/invoices/${p.invoice_id}`}
                    className="font-mono font-semibold text-[#0F766E] hover:underline"
                  >
                    {p.invoice_number}
                  </Link>
                  <p className="text-muted-foreground">
                    {p.payment_method}
                    {p.reference_number ? ` · Ref: ${p.reference_number}` : ''} ·{' '}
                    {new Date(p.paid_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                  </p>
                </div>
              </div>
              <p className="text-sm font-bold text-emerald-700 tabular-nums">
                ₹{Number(p.amount).toFixed(2)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
