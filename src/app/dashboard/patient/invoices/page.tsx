import { Suspense } from 'react'
import { requirePageAuth } from '@/lib/auth/authorization'
import { getLivePatientPortalGate } from '@/lib/patient-portal/preview-queries'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Invoices & Billing',
}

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
