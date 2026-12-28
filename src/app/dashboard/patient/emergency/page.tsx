import { Suspense } from 'react'
import { requirePageAuth } from '@/lib/auth/authorization'
import { getLivePatientPortalGate } from '@/lib/patient-portal/preview-queries'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Emergency Medicine Pickup',
}

export default function PatientEmergencyPickupPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="h-44 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <PatientEmergencyPickupContent />
    </Suspense>
  )
}

async function PatientEmergencyPickupContent() {
  await requirePageAuth('/dashboard/patient/emergency')
  const gate = await getLivePatientPortalGate()

  return (
    <PatientUnavailableCard
      title="Emergency Medicine Pickup"
      description="Track nearby partner medical store routing, store confirmation, packing progress, and your 6-digit pickup OTP."
      gate={gate}
      simulatorTab="emergency"
    />
  )
}
