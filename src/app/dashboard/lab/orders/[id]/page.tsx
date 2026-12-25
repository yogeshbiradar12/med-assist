import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { ArrowLeft, FlaskConical, ShieldCheck } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { getLabOrderDetail } from '@/lib/laboratory/queries'
import { formatLabOrderCode } from '@/lib/laboratory/utils'
import { LabReportDocument } from '@/components/laboratory/lab-report-document'
import { PrintLabReportButton } from '@/components/laboratory/print-lab-report-button'
import { LabOrderStatusActions } from '@/components/laboratory/lab-order-status-actions'
import { LabResultEntryCard } from '@/components/laboratory/lab-result-entry-card'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Laboratory Order Processing & Report',
}

type PageProps = {
  params: Promise<{
    id: string
  }>
}

export default function LabOrderDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading laboratory order...
          </p>
        </div>
      }
    >
      <LabOrderDetailContent params={params} />
    </Suspense>
  )
}

async function LabOrderDetailContent({ params }: PageProps) {
  const user = await requirePageAuth('/dashboard/lab/orders')
  const { id } = await params

  const detail = await getLabOrderDetail(id)

  if (!detail) {
    notFound()
  }

  const { order, results } = detail
  const isLabStaff = PERMISSIONS.canProcessLabOrders.includes(user.profile.role)
  const isActionable =
    order.status === 'PENDING' || order.status === 'IN_PROGRESS'

  return (
    <div className="space-y-6 animate-enter print:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/lab/orders"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to laboratory order queue
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <PrintLabReportButton isFinalized={order.status === 'COMPLETED'} />
        </div>
      </div>

      {/* Processing Controls (Hidden in Print) */}
      {isLabStaff && order.status === 'PENDING' && (
        <div className="premium-card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between print:hidden">
          <div>
            <p className="text-sm font-semibold text-[#0F172A]">
              Order {formatLabOrderCode(order.lab_order_id)} — Sample Receipt
              &amp; Processing
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Accept sample receipt to move this order to In Progress, or record
              results directly below.
            </p>
          </div>
          <LabOrderStatusActions
            labOrderId={order.lab_order_id}
            status={order.status}
            canStartProcessing
            canCancel={order.finalized_count === 0}
          />
        </div>
      )}

      {!isLabStaff && isActionable && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4 print:hidden">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <p className="text-xs text-teal-900">
            Viewing in read-only administrator oversight mode. Only authorized
            laboratory technologist accounts can process samples or record test
            results.
          </p>
        </div>
      )}

      {/* Test Result Entry & Finalization Cards (Hidden in Print) */}
      {isActionable && (
        <section className="premium-card p-6 space-y-4 print:hidden">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-blue-50 text-blue-700">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Record &amp; Finalize Test Results ({order.finalized_count}/
                {order.test_count})
              </h2>
              <p className="text-xs text-muted-foreground">
                Save drafts while testing or finalize each verified test result.
                Once all tests are finalized, the order automatically transitions
                to COMPLETED.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {results.map((res) => (
              <LabResultEntryCard
                key={res.result_id}
                result={res}
                canRecord={isLabStaff}
              />
            ))}
          </div>
        </section>
      )}

      {/* Printable Diagnostic Report Preview */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground print:hidden">
          Printable Laboratory Report
        </p>
        <LabReportDocument order={order} results={results} />
      </div>
    </div>
  )
}
