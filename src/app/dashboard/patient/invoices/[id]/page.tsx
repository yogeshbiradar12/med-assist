import { Suspense } from 'react'
import { requirePageAuth } from '@/lib/auth/authorization'
import { getLivePatientPortalGate } from '@/lib/patient-portal/preview-queries'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Invoice Details',
}

export default function PatientInvoiceDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="h-44 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <PatientInvoiceDetailContent />
    </Suspense>
  )
}

async function PatientInvoiceDetailContent() {
  await requirePageAuth('/dashboard/patient/invoices')
  const gate = await getLivePatientPortalGate()

  return (
    <PatientUnavailableCard
      title="Invoice Details"
      description="View itemized hospital charges, payment history, and printable invoice receipt."
      gate={gate}
      simulatorTab="invoices"
    />
  )
}
