import Link from 'next/link'
import { Suspense } from 'react'
import { ArrowRight, Receipt } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { isBillingMockModeEnabled } from '@/lib/billing/repository'
import { getLivePatientPortalGate } from '@/lib/patient-portal/preview-queries'
import { getLivePatientPharmacyAndBillingData } from '@/lib/patient-portal/live-pharmacy-billing'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'My Invoices & Billing' }

export default function PatientInvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="h-44 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <PatientInvoicesContent />
    </Suspense>
  )
}

async function PatientInvoicesContent() {
  await requirePageAuth('/dashboard/patient/invoices')

  if (isBillingMockModeEnabled()) {
    const gate = await getLivePatientPortalGate()
    return (
      <PatientUnavailableCard
        title="My Invoices & Billing"
        description="Review your hospital invoices, itemized charges, amounts paid, outstanding balance, and printable receipts."
        gate={gate}
        simulatorTab="invoices"
      />
    )
  }

  const { invoices } = await getLivePatientPharmacyAndBillingData()
  const totalInvoiced = invoices.reduce((s, i) => s + Number(i.total), 0)
  const totalPaid = invoices.reduce((s, i) => s + Number(i.amount_paid), 0)
  const totalBalance = invoices.reduce((s, i) => s + Number(i.outstanding_balance), 0)

  return (
    <div className="space-y-6 animate-enter">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          My Invoices &amp; Billing
        </h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Read-only view of your issued hospital invoices, paid amounts, and remaining balances.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="premium-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Invoiced</p>
          <p className="mt-1 text-xl font-bold text-[#0F172A]">₹{totalInvoiced.toFixed(2)}</p>
        </div>
        <div className="premium-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Paid</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">₹{totalPaid.toFixed(2)}</p>
        </div>
        <div className="premium-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Outstanding Balance</p>
          <p className="mt-1 text-xl font-bold text-[#DC2626]">₹{totalBalance.toFixed(2)}</p>
        </div>
      </div>

      {invoices.length === 0 ? (
        <div className="premium-card p-8 text-center text-sm text-muted-foreground">
          No issued invoices found for your account.
        </div>
      ) : (
        <div className="premium-card overflow-hidden">
          <div className="divide-y divide-border">
            {invoices.map((inv) => (
              <Link
                key={inv.invoice_id}
                href={`/dashboard/patient/invoices/${inv.invoice_id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50/70"
              >
                <div className="flex items-center gap-3">
                  <Receipt className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                  <div>
                    <p className="font-mono text-sm font-semibold text-[#0F172A]">
                      {inv.invoice_number}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(inv.issued_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} · {inv.status}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-right text-xs">
                  <div>
                    <p className="font-semibold text-[#0F172A]">₹{Number(inv.total).toFixed(2)}</p>
                    <p className="text-muted-foreground">Due: ₹{Number(inv.outstanding_balance).toFixed(2)}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
