import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { ArrowLeft, Stethoscope } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientLabReportDetail } from '@/lib/patient-portal/queries'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import { LabReportDocument } from '@/components/laboratory/lab-report-document'
import { PrintLabReportButton } from '@/components/laboratory/print-lab-report-button'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Laboratory Report',
}

type PageProps = {
  params: Promise<{
    id: string
  }>
}

export default function PatientLabReportDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading laboratory report...
          </p>
        </div>
      }
    >
      <PatientLabReportDetailContent params={params} />
    </Suspense>
  )
}

async function PatientLabReportDetailContent({ params }: PageProps) {
  const user = await requirePageAuth('/dashboard/patient/lab-reports')
  const { id } = await params

  const { linkedPatient, detail } = await getPatientLabReportDetail(id)

  if (!linkedPatient) {
    return (
      <div className="space-y-6 animate-enter">
        <Link
          href="/dashboard/patient/lab-reports"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to my laboratory reports
        </Link>
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="your finalized laboratory reports"
        />
      </div>
    )
  }

  if (!detail) {
    notFound()
  }

  return (
    <div className="space-y-6 animate-enter print:space-y-4">
      {/* Top Action Bar (Hidden in Print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/patient/lab-reports"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to my laboratory reports
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dashboard/patient/medical-records/${detail.order.encounter_id}`}
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Stethoscope className="h-3.5 w-3.5" />
            View Consultation
          </Link>
          <PrintLabReportButton isFinalized={detail.order.status === 'COMPLETED'} />
        </div>
      </div>

      {/* Reusable Printable Laboratory Report Document (Finalized Results Only) */}
      <LabReportDocument order={detail.order} results={detail.results} />
    </div>
  )
}
