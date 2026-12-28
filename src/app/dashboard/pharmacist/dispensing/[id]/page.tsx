import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft, ShieldAlert } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getDispensingDetailPageData } from '@/lib/pharmacy/queries'
import { createClient } from '@/lib/supabase/server'
import { DispensingDetailClient } from '@/components/pharmacy/dispensing-detail-client'
import {
  PharmacistCollectionInvoiceCard,
  type PharmacistPrescriptionInvoiceSnapshot,
} from '@/components/pharmacy/pharmacist-collection-invoice-card'
import { PreviewModeBanner } from '@/components/pharmacy/pharmacy-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Review Prescription for Dispensing',
}

type PageProps = {
  params: Promise<{ id: string }>
}

export default function PharmacistDispensingDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-36 rounded-2xl border bg-slate-100" />
          <div className="h-56 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading prescription dispensing details...
          </p>
        </div>
      }
    >
      <DispensingDetailContent params={params} />
    </Suspense>
  )
}

async function DispensingDetailContent({ params }: PageProps) {
  await requirePageAuth('/dashboard/pharmacist/dispensing')
  const { id } = await params

  const result = await getDispensingDetailPageData(id)

  if (result.status === 'not_found') {
    notFound()
  }

  let invoiceSnapshot: PharmacistPrescriptionInvoiceSnapshot | null = null
  if (result.status === 'ready' && result.mode === 'supabase') {
    try {
      const supabase = await createClient()
      const rpcClient = supabase as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{
          data: PharmacistPrescriptionInvoiceSnapshot | null
          error: { message: string } | null
        }>
      }
      const { data, error } = await rpcClient.rpc(
        'get_pharmacist_prescription_invoice',
        { p_prescription_id: id }
      )
      if (!error && data) {
        invoiceSnapshot = data
      }
    } catch {
      // Gracefully omit if Migration 035 is not yet applied on shared Supabase
    }
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/pharmacist/dispensing"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to dispensing queue
      </Link>

      {result.status === 'unavailable' && (
        <div
          role="alert"
          className="premium-card border-amber-200 bg-amber-50/60 p-6"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-[#0F172A]">
                Prescription Dispensing Service Unavailable
              </h1>
              <p className="text-sm text-muted-foreground">{result.reason}</p>
              {result.isDevelopment && (
                <p className="rounded-lg border border-amber-200 bg-white/80 px-3 py-2 font-mono text-xs text-amber-950">
                  Local development preview: add{' '}
                  <strong>PHARMACY_MOCK_MODE=true</strong> to{' '}
                  <code>.env.local</code> and restart the dev server.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {result.status === 'error' && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Unable to load prescription</p>
            <p className="mt-0.5 text-xs text-red-800">{result.message}</p>
          </div>
        </div>
      )}

      {result.status === 'ready' && (
        <>
          {result.mode === 'mock' && <PreviewModeBanner />}
          <DispensingDetailClient detail={result.detail} />
          <PharmacistCollectionInvoiceCard
            prescriptionId={result.detail.prescription.prescription_id}
            patientName={result.detail.prescription.patient_name}
            attendantName={result.detail.attendant_name}
            canCollect={
              result.detail.prescription.status === 'DISPENSED' ||
              result.detail.packing_status === 'READY_FOR_COLLECTION'
            }
            snapshot={invoiceSnapshot}
          />
        </>
      )}
    </div>
  )
}
