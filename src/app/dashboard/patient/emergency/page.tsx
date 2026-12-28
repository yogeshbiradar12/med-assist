import { Suspense } from 'react'
import { MapPin, Phone, Siren } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { isPharmacyMockModeEnabled } from '@/lib/pharmacy/repository'
import { getLivePatientPortalGate } from '@/lib/patient-portal/preview-queries'
import { getLivePatientPharmacyAndBillingData } from '@/lib/patient-portal/live-pharmacy-billing'
import { PatientUnavailableCard } from '@/components/patient-portal/patient-unavailable-card'
import { PatientLiveOtpButton } from '@/components/patient-portal/patient-live-otp-button'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Emergency Medicine Pickup' }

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

  if (isPharmacyMockModeEnabled()) {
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

  const { emfPickups } = await getLivePatientPharmacyAndBillingData()

  return (
    <div className="space-y-6 animate-enter">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          Emergency Medicine Pickup
        </h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Track partner medical store confirmation, packing progress, and generate your secure 6-digit pickup OTP.
        </p>
      </div>

      {emfPickups.length === 0 ? (
        <div className="premium-card p-8 text-center text-sm text-muted-foreground">
          No emergency nearby-store pickup requests linked to your account.
        </div>
      ) : (
        <div className="space-y-4">
          {emfPickups.map((p) => (
            <div key={p.emergency_request_id} className="premium-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <Siren className="mt-0.5 h-5 w-5 text-[#DC2626]" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold text-[#0F172A]">
                      {p.item_name} · {p.quantity} {p.unit}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      Ref: {p.collection_reference ?? p.emergency_request_id.slice(0, 8)}
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-[#0F766E]">
                  {p.pickup_status ?? 'SEARCHING'}
                </span>
              </div>

              {p.accepted_store_name && (
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <strong className="text-[#0F172A]">{p.accepted_store_name}</strong>
                    {p.store_address ? ` — ${p.store_address}` : ''}
                  </span>
                  {p.store_phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      {p.store_phone}
                    </span>
                  )}
                </div>
              )}

              {p.pickup_status === 'READY_FOR_PICKUP' && (
                <PatientLiveOtpButton requestId={p.emergency_request_id} />
              )}

              {p.pickup_status === 'COLLECTED' && p.collected_at && (
                <p className="mt-3 text-xs font-medium text-emerald-700">
                  Collected by {p.collected_by_name ?? p.collected_by_type ?? 'Patient'} on{' '}
                  {new Date(p.collected_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
