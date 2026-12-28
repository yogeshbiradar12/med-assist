import { Suspense } from 'react'
import { requirePageAuth } from '@/lib/auth/authorization'
import { getLivePatientPortalGate } from '@/lib/patient-portal/queries'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Prescriptions & Pharmacy',
}

export default function PatientPrescriptionsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="h-44 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <PatientPrescriptionsContent />
    </Suspense>
  )
}

async function PatientPrescriptionsContent() {
  await requirePageAuth('/dashboard/patient/prescriptions')
  const gate = await getLivePatientPortalGate()

  return (
    <PatientUnavailableCard
      title="My Prescriptions & Pharmacy"
      description="View your doctor-issued prescriptions, medicine directions, packing status, hospital collection readiness, and approved equivalents."
      gate={gate}
      simulatorTab="pharmacy"
    />
  )
}
