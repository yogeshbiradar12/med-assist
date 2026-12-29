import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { ArrowLeft, Stethoscope } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientPrescriptionDetail } from '@/lib/patient-portal/queries'
import { getLivePatientPharmacyAndBillingData } from '@/lib/patient-portal/live-pharmacy-billing'
import { formatPrescriptionCode } from '@/lib/prescriptions/utils'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import { PatientRxCollectionOtpCard } from '@/components/patient-portal/patient-rx-collection-otp-card'
import { PrescriptionDocument } from '@/components/prescriptions/prescription-document'
import { PrintPrescriptionButton } from '@/components/prescriptions/print-prescription-button'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Prescription Details',
}

type PageProps = {
  params: Promise<{
    id: string
  }>
}

export default function PatientPrescriptionDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading prescription details...
          </p>
        </div>
      }
    >
      <PatientPrescriptionDetailContent params={params} />
    </Suspense>
  )
}

async function PatientPrescriptionDetailContent({ params }: PageProps) {
  const user = await requirePageAuth('/dashboard/patient/prescriptions')
  const { id } = await params

  const [{ linkedPatient, detail }, liveData] = await Promise.all([
    getPatientPrescriptionDetail(id),
    getLivePatientPharmacyAndBillingData().catch(() => ({
      prescriptions: [],
      emfPickups: [],
      invoices: [],
    })),
  ])
  const liveRx = liveData.prescriptions.find((p) => p.prescription_id === id)

  if (!linkedPatient) {
    return (
      <div className="space-y-6 animate-enter">
        <Link
          href="/dashboard/patient/prescriptions"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to my prescriptions
        </Link>
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="your prescriptions"
        />
      </div>
    )
  }

  if (!detail) {
    if (!liveRx) {
      notFound()
    }

    return (
      <div className="space-y-6 animate-enter">
        <Link
          href="/dashboard/patient/prescriptions"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to my prescriptions
        </Link>

        <PatientRxCollectionOtpCard
          prescriptionId={liveRx.prescription_id}
          prescriptionStatus={liveRx.status}
          collectionState={liveRx}
        />

        <div className="premium-card p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-4">
            <div>
              <p className="text-base font-bold text-[#0F172A]">
                {linkedPatient.full_name}{' '}
                <span className="font-mono text-xs font-normal text-muted-foreground">
                  ({linkedPatient.mrn})
                </span>
              </p>
              <h1 className="font-mono text-sm font-semibold text-slate-700">
                {formatPrescriptionCode(liveRx.prescription_id)} · Dr.{' '}
                {liveRx.doctor_name}
              </h1>
            </div>
            <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-[#0F766E]">
              {liveRx.status}
            </span>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border">
            {liveRx.items.map((item) => (
              <div key={item.item_id} className="p-3.5 text-xs">
                <p className="font-semibold text-[#0F172A]">
                  {item.dispensed_medicine_name ?? item.medicine_name}
                  {item.strength ? ` (${item.strength})` : ''} · Qty:{' '}
                  {item.quantity}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {item.dosage} · {item.frequency} · {item.duration_days} days
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  const { prescription, items } = detail

  return (
    <div className="space-y-6 animate-enter print:space-y-4">
      {/* Top Action Bar (Hidden in Print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/patient/prescriptions"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to my prescriptions
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dashboard/patient/medical-records/${prescription.encounter_id}`}
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Stethoscope className="h-3.5 w-3.5" />
            View Consultation
          </Link>
          <PrintPrescriptionButton />
        </div>
      </div>

      {/* Hospital Pharmacy Collection OTP & Collection Status (Hidden in Print) */}
      <PatientRxCollectionOtpCard
        prescriptionId={prescription.prescription_id}
        prescriptionStatus={prescription.status}
        collectionState={liveRx ?? null}
      />

      {/* Reusable Printable Prescription Document (Read-Only) */}
      <PrescriptionDocument prescription={prescription} items={items} />
    </div>
  )
}
