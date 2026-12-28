import { Suspense } from 'react'
import { requirePageAuth } from '@/lib/auth/authorization'
import { getLivePatientPortalGate } from '@/lib/patient-portal/preview-queries'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Payment History',
}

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
