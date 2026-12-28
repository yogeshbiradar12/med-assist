import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { ArrowLeft, Stethoscope } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientPrescriptionDetail } from '@/lib/patient-portal/queries'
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

  const { linkedPatient, detail } = await getPatientPrescriptionDetail(id)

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
    notFound()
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

      {/* Hospital Pharmacy Collection OTP (Hidden in Print) */}
      <PatientRxCollectionOtpCard
        prescriptionId={prescription.prescription_id}
        prescriptionStatus={prescription.status}
      />

      {/* Reusable Printable Prescription Document (Read-Only) */}
      <PrescriptionDocument prescription={prescription} items={items} />
    </div>
  )
}
