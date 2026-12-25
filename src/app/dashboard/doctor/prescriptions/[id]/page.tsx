import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import {
  ArrowLeft,
  CheckCircle2,
  Stethoscope,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPrescriptionDetail } from '@/lib/prescriptions/queries'
import { formatPrescriptionCode } from '@/lib/prescriptions/utils'
import { PrintPrescriptionButton } from '@/components/prescriptions/print-prescription-button'
import { PrescriptionDocument } from '@/components/prescriptions/prescription-document'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Prescription Details',
}

type PageProps = {
  params: Promise<{
    id: string
  }>
  searchParams: Promise<{
    created?: string
  }>
}

export default function PrescriptionDetailPage({
  params,
  searchParams,
}: PageProps) {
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
      <PrescriptionDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function PrescriptionDetailContent({ params, searchParams }: PageProps) {
  await requirePageAuth('/dashboard/doctor/prescriptions')
  const [{ id }, query] = await Promise.all([params, searchParams])

  const detail = await getPrescriptionDetail(id)

  if (!detail) {
    notFound()
  }

  const { prescription, items } = detail
  const rxCode = formatPrescriptionCode(prescription.prescription_id)
  const justCreated = query.created === '1'

  return (
    <div className="space-y-6 animate-enter print:space-y-4">
      {/* Top Action Bar (Hidden in Print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/doctor/prescriptions"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to prescriptions
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dashboard/doctor/encounters/${prescription.encounter_id}`}
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Stethoscope className="h-3.5 w-3.5" />
            Open Encounter
          </Link>
          <PrintPrescriptionButton />
        </div>
      </div>

      {/* Creation Feedback Banner (Hidden in Print) */}
      {justCreated && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 print:hidden"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Prescription <strong>{rxCode}</strong> has been issued with status{' '}
            <strong>PENDING</strong> and is now available to the hospital
            pharmacy for dispensing.
          </span>
        </div>
      )}

      {/* Printable Prescription Document */}
      <PrescriptionDocument prescription={prescription} items={items} />
    </div>
  )
}
