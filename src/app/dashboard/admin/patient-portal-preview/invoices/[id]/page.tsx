import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { AlertCircle, ShieldAlert } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getAdminPatientInvoicePreviewData } from '@/lib/patient-portal/preview-queries'
import { PatientInvoiceDetailView } from '@/components/patient-portal/patient-invoice-detail-view'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Patient Invoice Receipt (Admin Preview)',
}

type PageProps = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ patientId?: string }>
}

export default function AdminPatientInvoicePreviewPage({
  params,
  searchParams,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-64 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <AdminPatientInvoiceContent params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function AdminPatientInvoiceContent({ params, searchParams }: PageProps) {
  await requirePageAuth('/dashboard/admin/patient-portal-preview')
  const { id } = await params
  const query = await searchParams

  const result = await getAdminPatientInvoicePreviewData({
    patientId: query.patientId,
    invoiceId: id,
  })

  if (result.status === 'not_found') {
    notFound()
  }

  if (result.status === 'unavailable') {
    return (
      <div
        role="alert"
        className="premium-card border-amber-200 bg-amber-50/60 p-6"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <h1 className="text-lg font-bold text-[#0F172A]">
              Patient Invoice Preview Unavailable
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {result.reason}
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (result.status === 'error') {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
      >
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
        <span>{result.message}</span>
      </div>
    )
  }

  return (
    <PatientInvoiceDetailView
      patient={result.patient}
      invoice={result.invoice}
      backHref={`/dashboard/admin/patient-portal-preview?patientId=${encodeURIComponent(result.patient.patient_id)}&tab=invoices`}
      backLabel={`Back to ${result.patient.full_name}'s Invoices`}
      isPreview
    />
  )
}
