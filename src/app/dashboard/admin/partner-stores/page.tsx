import Link from 'next/link'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft, ShieldAlert } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPartnerStoreSimulatorPageData } from '@/lib/pharmacy/queries'
import { PartnerStoreSimulatorClient } from '@/components/pharmacy/partner-store-simulator-client'
import { PreviewModeBanner } from '@/components/pharmacy/pharmacy-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Partner Medical Store Simulator (Admin Preview)',
}

type PageProps = {
  searchParams: Promise<{
    storeId?: string
  }>
}

export default function AdminPartnerStoreSimulatorPage({
  searchParams,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-2xl border bg-slate-100" />
            ))}
          </div>
          <div className="h-72 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <PartnerStoreSimulatorContent searchParams={searchParams} />
    </Suspense>
  )
}

async function PartnerStoreSimulatorContent({ searchParams }: PageProps) {
  // Strictly ADMIN-only via existing ROUTE_ROLE_MAP (/dashboard/admin -> ['ADMIN'])
  await requirePageAuth('/dashboard/admin/partner-stores')
  const params = await searchParams
  const result = await getPartnerStoreSimulatorPageData(params.storeId)

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/dashboard/pharmacist/emergency"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Emergency Medicine Finder
        </Link>
        <Link
          href="/dashboard/admin"
          className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
        >
          Admin Overview
        </Link>
      </div>

      {result.status === 'unavailable' && (
        <div
          role="alert"
          className="premium-card border-amber-200 bg-amber-50/60 p-6"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-[#0F172A]">
                Partner Medical Store Simulator Unavailable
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
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
          <span>{result.message}</span>
        </div>
      )}

      {result.status === 'ready' && (
        <>
          {result.mode === 'mock' && <PreviewModeBanner />}
          <PartnerStoreSimulatorClient overview={result.overview} />
        </>
      )}
    </div>
  )
}
