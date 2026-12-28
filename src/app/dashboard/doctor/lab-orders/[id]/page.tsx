import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { ArrowLeft, CheckCircle2, Stethoscope } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { getLabOrderDetail } from '@/lib/laboratory/queries'
import { formatLabOrderCode } from '@/lib/laboratory/utils'
import { LabReportDocument } from '@/components/laboratory/lab-report-document'
import { PrintLabReportButton } from '@/components/laboratory/print-lab-report-button'
import { LabOrderStatusActions } from '@/components/laboratory/lab-order-status-actions'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Laboratory Order Report',
}

type PageProps = {
  params: Promise<{
    id: string
  }>
  searchParams: Promise<{
    created?: string
  }>
}

export default function DoctorLabOrderDetailPage({
  params,
  searchParams,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading laboratory order report...
          </p>
        </div>
      }
    >
      <DoctorLabOrderDetailContent
        params={params}
        searchParams={searchParams}
      />
    </Suspense>
  )
}

async function DoctorLabOrderDetailContent({
  params,
  searchParams,
}: PageProps) {
  const user = await requirePageAuth('/dashboard/doctor/lab-orders')
  const [{ id }, query] = await Promise.all([params, searchParams])

  const detail = await getLabOrderDetail(id)

  if (!detail) {
    notFound()
  }

  const { order, results } = detail
  const orderCode = formatLabOrderCode(order.lab_order_id)
  const justCreated = query.created === '1'
  const canDoctorCancel =
    PERMISSIONS.canOrderLabTests.includes(user.profile.role) &&
    order.ordered_by === user.id &&
    order.status === 'PENDING' &&
    order.finalized_count === 0

  return (
    <div className="space-y-6 animate-enter print:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/doctor/lab-orders"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to laboratory orders
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dashboard/doctor/encounters/${order.encounter_id}`}
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Stethoscope className="h-3.5 w-3.5" />
            Open Encounter
          </Link>
          <PrintLabReportButton isFinalized={order.status === 'COMPLETED'} />
        </div>
      </div>

      {justCreated && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 print:hidden"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Laboratory order <strong>{orderCode}</strong> has been submitted
            with status <strong>PENDING</strong> and queued for laboratory
            staff. You may complete the consultation while testing proceeds.
          </span>
        </div>
      )}

      {canDoctorCancel && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white px-5 py-3.5 print:hidden">
          <p className="text-xs text-muted-foreground">
            This order is still <strong>PENDING</strong> with no recorded
            results and may be cancelled if ordered in error.
          </p>
          <LabOrderStatusActions
            labOrderId={order.lab_order_id}
            status={order.status}
            canStartProcessing={false}
            canCancel
          />
        </div>
      )}

      <LabReportDocument order={order} results={results} />
    </div>
  )
}
