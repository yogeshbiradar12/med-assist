import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { AlertCircle, ArrowLeft, ShieldAlert } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getEmergencyDetailPageData } from '@/lib/pharmacy/queries'
import { EmergencyDetailClient } from '@/components/pharmacy/emergency-detail-client'
import { PreviewModeBanner } from '@/components/pharmacy/pharmacy-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Emergency Medicine Request Details',
}

type PageProps = {
  params: Promise<{ id: string }>
}

export default function PharmacistEmergencyDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-36 rounded-2xl border bg-slate-100" />
          <div className="h-56 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <EmergencyDetailContent params={params} />
    </Suspense>
  )
}

async function EmergencyDetailContent({ params }: PageProps) {
  await requirePageAuth('/dashboard/pharmacist/emergency')
  const { id } = await params
  const result = await getEmergencyDetailPageData(id)

  if (result.status === 'not_found') {
    notFound()
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/pharmacist/emergency"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Emergency Medicine Finder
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
                Emergency Request Unavailable
              </h1>
              <p className="text-sm text-muted-foreground">{result.reason}</p>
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
          <EmergencyDetailClient
            request={result.request}
            canOpenPartnerSimulator={result.canOpenPartnerSimulator}
          />
        </>
      )}
    </div>
  )
}
