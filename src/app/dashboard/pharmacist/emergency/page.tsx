import Link from 'next/link'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft, ShieldAlert } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getEmergencyQueuePageData } from '@/lib/pharmacy/queries'
import { EmergencyQueueWorkspace } from '@/components/pharmacy/emergency-queue-workspace'
import { PreviewModeBanner } from '@/components/pharmacy/pharmacy-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Emergency Medicine Finder',
}

type PageProps = {
  searchParams: Promise<{
    q?: string
    status?: string
    priority?: string
    mode?: string
    action?: string
    medicineId?: string
    qty?: string
    rxId?: string
    rxItemId?: string
  }>
}

export default function PharmacistEmergencyPage({ searchParams }: PageProps) {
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
      <EmergencyQueueContent searchParams={searchParams} />
    </Suspense>
  )
}

async function EmergencyQueueContent({ searchParams }: PageProps) {
  await requirePageAuth('/dashboard/pharmacist/emergency')
  const params = await searchParams
  const result = await getEmergencyQueuePageData({
    q: params.q,
    status: params.status,
    priority: params.priority,
    mode: params.mode,
  })

  const parsedQty = params.qty ? Number(params.qty) : undefined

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
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-[#0F172A]">
                Emergency Medicine Finder Unavailable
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
          <EmergencyQueueWorkspace
            requests={result.requests}
            summary={result.summary}
            activeMedicines={result.activeMedicines}
            equipmentCatalog={result.equipmentCatalog}
            canOpenPartnerSimulator={result.canOpenPartnerSimulator}
            filters={result.filters}
            prefill={{
              openCreate: params.action === 'create',
              mode:
                params.mode === 'HOSPITAL_PROCUREMENT'
                  ? 'HOSPITAL_PROCUREMENT'
                  : 'NEARBY_STORE_PICKUP',
              medicineId: params.medicineId,
              quantity:
                parsedQty && Number.isInteger(parsedQty) && parsedQty > 0
                  ? parsedQty
                  : undefined,
              rxId: params.rxId,
              rxItemId: params.rxItemId,
            }}
          />
        </>
      )}
    </div>
  )
}
