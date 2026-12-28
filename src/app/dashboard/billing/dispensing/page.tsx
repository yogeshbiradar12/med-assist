import Link from 'next/link'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getDispensingBillingQueueData } from '@/lib/billing/queries'
import {
  BillingPreviewBanner,
  BillingUnavailableCard,
} from '@/components/billing/billing-badges'
import { DispensingBillingClient } from '@/components/billing/dispensing-billing-client'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Dispensing Billing Queue' }

export default function BillingDispensingQueuePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-72 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <DispensingBillingContent />
    </Suspense>
  )
}

async function DispensingBillingContent() {
  await requirePageAuth('/dashboard/billing/dispensing')
  const result = await getDispensingBillingQueueData()

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/billing"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to billing overview
      </Link>

      {result.status === 'unavailable' && (
        <BillingUnavailableCard
          title="Dispensing Billing Queue Unavailable"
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
          <DispensingBillingClient items={result.items} />
        </>
      )}
    </div>
  )
}
