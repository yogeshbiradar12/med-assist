import Link from 'next/link'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft, ShieldAlert } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getMedicineCatalogPageData } from '@/lib/pharmacy/queries'
import type { ExpiryStatus } from '@/lib/pharmacy/types'
import {
  MedicineCatalogWorkspace,
  type WorkspaceTab,
} from '@/components/pharmacy/medicine-catalog-workspace'
import { PreviewModeBanner } from '@/components/pharmacy/pharmacy-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Pharmacy Inventory',
}

const ROUTE_PATH = '/dashboard/pharmacist/inventory'

type PageProps = {
  searchParams: Promise<{
    q?: string
    category?: string
    form?: string
    active?: string
    stock?: string
    tab?: string
    action?: string
    expiry?: string
  }>
}

export default function PharmacistInventoryPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-28 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-72 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading pharmacy inventory workspace...
          </p>
        </div>
      }
    >
      <PharmacistInventoryContent searchParams={searchParams} />
    </Suspense>
  )
}

async function PharmacistInventoryContent({ searchParams }: PageProps) {
  await requirePageAuth(ROUTE_PATH)
  const params = await searchParams

  const result = await getMedicineCatalogPageData({
    q: params.q,
    category: params.category,
    form: params.form,
    active: params.active,
    stock: params.stock,
  })

  const initialTab: WorkspaceTab =
    params.tab === 'batches' || params.tab === 'transactions'
      ? params.tab
      : 'catalog'

  const initialAction = params.action === 'receive' ? 'receive' : undefined

  const rawExpiry = (params.expiry ?? '').trim().toUpperCase()
  const initialExpiryFilter: 'all' | ExpiryStatus =
    rawExpiry === 'HEALTHY' ||
    rawExpiry === 'EXPIRING_SOON' ||
    rawExpiry === 'EXPIRED'
      ? rawExpiry
      : 'all'

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/pharmacist"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to pharmacy overview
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
                Pharmacy Inventory Service Unavailable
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
            <p className="font-semibold">Unable to load pharmacy inventory</p>
            <p className="mt-0.5 text-xs text-red-800">{result.message}</p>
          </div>
        </div>
      )}

      {result.status === 'ready' && (
        <>
          {result.mode === 'mock' && <PreviewModeBanner />}
          <MedicineCatalogWorkspace
            key={`${initialTab}-${initialAction ?? 'none'}-${initialExpiryFilter}`}
            medicines={result.medicines}
            allMedicines={result.allMedicines}
            batches={result.batches}
            transactions={result.transactions}
            suppliers={result.suppliers}
            summary={result.summary}
            filters={result.filters}
            initialTab={initialTab}
            initialAction={initialAction}
            initialExpiryFilter={initialExpiryFilter}
          />
        </>
      )}
    </div>
  )
}
