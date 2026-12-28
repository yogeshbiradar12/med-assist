import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getInvoiceDetailPageData } from '@/lib/billing/queries'
import {
  BillingPreviewBanner,
  BillingUnavailableCard,
} from '@/components/billing/billing-badges'
import { InvoiceDetailClient } from '@/components/billing/invoice-detail-client'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Invoice Details' }

type PageProps = {
  params: Promise<{ id: string }>
}

export default function InvoiceDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-96 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <InvoiceDetailContent params={params} />
    </Suspense>
  )
}

async function InvoiceDetailContent({ params }: PageProps) {
  await requirePageAuth('/dashboard/billing/invoices')
  const { id } = await params
  const result = await getInvoiceDetailPageData(id)

  if (result.status === 'not_found') {
    notFound()
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/billing/invoices"
        className="print:hidden inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to invoices
      </Link>

      {result.status === 'unavailable' && (
        <BillingUnavailableCard
          title="Invoice Details Unavailable"
          reason={result.reason}
          isDevelopment={result.isDevelopment}
        />
      )}

      {result.status === 'error' && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
          <span>{result.message}</span>
        </div>
      )}

      {result.status === 'ready' && (
        <>
          {result.mode === 'mock' && <BillingPreviewBanner />}
          <InvoiceDetailClient detail={result.detail} />
        </>
      )}
    </div>
  )
}
