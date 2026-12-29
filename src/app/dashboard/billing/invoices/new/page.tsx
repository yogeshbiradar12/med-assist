import Link from 'next/link'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getCreateInvoicePageData } from '@/lib/billing/queries'
import { createClient } from '@/lib/supabase/server'
import {
  BillingPreviewBanner,
  BillingUnavailableCard,
} from '@/components/billing/billing-badges'
import {
  ConsultationBillingPanel,
  type CompletedConsultationBillingItem,
} from '@/components/billing/consultation-billing-panel'
import { CreateInvoiceForm } from '@/components/billing/create-invoice-form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Create Invoice' }

export default function CreateInvoicePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-80 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <CreateInvoiceContent />
    </Suspense>
  )
}

async function CreateInvoiceContent() {
  await requirePageAuth('/dashboard/billing/invoices/new')
  const result = await getCreateInvoicePageData()

  let completedEncounters: CompletedConsultationBillingItem[] = []
  if (result.status === 'ready' && result.mode === 'supabase') {
    try {
      const supabase = await createClient()
      const rpcClient = supabase as unknown as {
        rpc: (
          fn: string
        ) => Promise<{
          data: CompletedConsultationBillingItem[] | null
          error: { message: string } | null
        }>
      }
      const { data, error } = await rpcClient.rpc(
        'get_billing_completed_encounters'
      )
      if (!error && Array.isArray(data)) {
        completedEncounters = data
      }
    } catch {
      // Gracefully omit if Migration 038 is not yet applied
    }
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/billing/invoices"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to invoices
      </Link>

      {result.status === 'unavailable' && (
        <BillingUnavailableCard
          title="Invoice Creation Unavailable"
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
          <ConsultationBillingPanel encounters={completedEncounters} />
          <CreateInvoiceForm patients={result.patients} />
        </>
      )}
    </div>
  )
}
