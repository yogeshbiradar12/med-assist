import Link from 'next/link'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft, ShieldAlert } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getAdminPatientSimulatorPageData } from '@/lib/patient-portal/preview-queries'
import type { PatientPortalTab } from '@/lib/patient-portal/types'
import { PatientPortalWorkspace } from '@/components/patient-portal/patient-portal-workspace'
import { PreviewModeBanner } from '@/components/pharmacy/pharmacy-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Patient Portal Simulator (Admin Preview)',
}

type PageProps = {
  searchParams: Promise<{
    patientId?: string
    tab?: string
  }>
}

const VALID_TABS = new Set<PatientPortalTab>([
  'overview',
  'pharmacy',
  'emergency',
  'invoices',
  'payments',
])

export default function AdminPatientPortalSimulatorPage({
  searchParams,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-2xl border bg-slate-100" />
            ))}
          </div>
          <div className="h-72 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <AdminPatientSimulatorContent searchParams={searchParams} />
    </Suspense>
  )
}

async function AdminPatientSimulatorContent({ searchParams }: PageProps) {
  // Strictly ADMIN-only via existing ROUTE_ROLE_MAP (/dashboard/admin -> ['ADMIN'])
  await requirePageAuth('/dashboard/admin/patient-portal-preview')
  const params = await searchParams
  const result = await getAdminPatientSimulatorPageData(params.patientId)

  const rawTab = (params.tab ?? 'overview').toLowerCase() as PatientPortalTab
  const initialTab: PatientPortalTab = VALID_TABS.has(rawTab)
    ? rawTab
    : 'overview'

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/dashboard/admin"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Admin Overview
        </Link>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <Link
            href="/dashboard/pharmacist"
            className="font-medium text-muted-foreground hover:text-foreground hover:underline"
          >
            Pharmacist Dashboard
          </Link>
          <Link
            href="/dashboard/admin/partner-stores"
            className="font-medium text-muted-foreground hover:text-foreground hover:underline"
          >
            Partner Store Simulator
          </Link>
          <Link
            href="/dashboard/billing"
            className="font-medium text-muted-foreground hover:text-foreground hover:underline"
          >
            Billing Dashboard
          </Link>
        </div>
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
                Patient Portal Simulator Unavailable
              </h1>
              <p className="text-sm text-muted-foreground">{result.reason}</p>
              {result.isDevelopment && (
                <p className="rounded-lg border border-amber-200 bg-white/80 px-3 py-2 font-mono text-xs text-amber-950">
                  Local development preview: set{' '}
                  <strong>PHARMACY_MOCK_MODE=true</strong> and{' '}
                  <strong>BILLING_MOCK_MODE=true</strong> in{' '}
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
          <PreviewModeBanner />
          <PatientPortalWorkspace
            snapshot={result.snapshot}
            patients={result.patients}
            initialTab={initialTab}
            isAdminSimulator
            basePath="/dashboard/admin/patient-portal-preview"
          />
        </>
      )}
    </div>
  )
}
