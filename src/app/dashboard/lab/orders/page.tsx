import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  Clock,
  Eye,
  Filter,
  FlaskConical,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { getLabOrders } from '@/lib/laboratory/queries'
import {
  formatLabISTDateTime,
  formatLabOrderCode,
  LAB_ORDER_STATUS_META,
  LAB_ORDER_STATUSES,
} from '@/lib/laboratory/utils'
import { LabOrderStatusBadge } from '@/components/laboratory/lab-badges'
import { LabOrderStatusActions } from '@/components/laboratory/lab-order-status-actions'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Laboratory Order Queue',
}

const BASE_PATH = '/dashboard/lab/orders'

type PageProps = {
  searchParams: Promise<{
    q?: string
    status?: string
  }>
}

export default function LabOrdersPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading laboratory order queue...
          </p>
        </div>
      }
    >
      <LabOrdersContent searchParams={searchParams} />
    </Suspense>
  )
}

async function LabOrdersContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''

  let data: Awaited<ReturnType<typeof getLabOrders>> | null = null
  let errorMessage = ''

  try {
    data = await getLabOrders({ search, status })
  } catch {
    errorMessage =
      'Unable to load laboratory orders right now. Ensure migration 027 is applied and refresh.'
  }

  const orders = data?.orders ?? []
  const stats = data?.stats
  const isLabStaff = PERMISSIONS.canProcessLabOrders.includes(user.profile.role)
  const hasFilters = Boolean(search || status)

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/lab"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to laboratory overview
        </Link>

        <Link
          href="/dashboard/lab/results"
          className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
        >
          <FlaskConical className="h-3.5 w-3.5" />
          Result Entry &amp; History
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Header */}
      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-amber-50 text-amber-700">
            <ClipboardList className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Laboratory Order Queue
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {user.profile.full_name} · Accept pending samples, track
              in-progress diagnostic tests, and enter results.
            </p>
          </div>
        </div>
      </div>

      {!isLabStaff && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <div>
            <p className="text-sm font-semibold text-teal-900">
              Administrator Read-Only Oversight
            </p>
            <p className="mt-0.5 text-xs text-teal-800">
              Only authorized laboratory technologist accounts can accept
              samples, update processing statuses, and finalize test results.
            </p>
          </div>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Pending Sample Receipt
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
            {stats ? stats.pendingOrders : '—'}
          </p>
        </div>
        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            In Progress
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
            {stats ? stats.inProgressOrders : '—'}
          </p>
        </div>
        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Completed Orders
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
            {stats ? stats.completedOrders : '—'}
          </p>
        </div>
        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Pending Tests Total
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#0F172A]">
            {stats ? stats.pendingResults : '—'}
          </p>
        </div>
      </div>

      {/* Filters & Queue */}
      <div className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-8">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  defaultValue={search}
                  maxLength={100}
                  placeholder="Search patient name, MRN, doctor, test name, or order ID..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-4">
                <select
                  name="status"
                  defaultValue={status}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Statuses</option>
                  {LAB_ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {LAB_ORDER_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Filter className="h-3.5 w-3.5" />
                Apply Filters
              </button>
              {hasFilters && (
                <Link
                  href={BASE_PATH}
                  className="premium-button-outline inline-flex items-center px-3.5 py-2 text-xs"
                >
                  Clear Filters
                </Link>
              )}
            </div>
          </form>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="m-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {data && orders.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <ClipboardList className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              No laboratory orders in queue
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'No laboratory orders match your current search or status filter.'
                : 'Doctor-submitted laboratory orders will appear here for sample receipt and processing.'}
            </p>
          </div>
        )}

        {data && orders.length > 0 && (
          <div className="divide-y">
            {orders.map((order) => (
              <div
                key={order.lab_order_id}
                className="p-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0F172A]">
                      {formatLabOrderCode(order.lab_order_id)}
                    </span>
                    <LabOrderStatusBadge status={order.status} />
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" />
                      {formatLabISTDateTime(order.ordered_at)} IST
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
                      <UserRound className="h-3.5 w-3.5 text-blue-700" />
                      {order.patient_name}
                    </span>
                    <span className="font-mono text-muted-foreground">
                      {order.patient_mrn}
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      <Stethoscope className="h-3.5 w-3.5 text-teal-700" />
                      Dr. {order.doctor_name} ({order.department_name})
                    </span>
                  </div>

                  <p className="text-xs text-slate-700">
                    <strong>
                      {order.finalized_count}/{order.test_count} finalized:
                    </strong>{' '}
                    {order.test_names}
                  </p>

                  {order.notes?.trim() && (
                    <p className="text-xs text-muted-foreground">
                      <strong>Instructions:</strong> {order.notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                  {isLabStaff && order.status === 'PENDING' && (
                    <LabOrderStatusActions
                      labOrderId={order.lab_order_id}
                      status={order.status}
                      canStartProcessing
                      canCancel={order.finalized_count === 0}
                    />
                  )}
                  <Link
                    href={`/dashboard/lab/orders/${order.lab_order_id}`}
                    className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {order.status === 'COMPLETED'
                      ? 'View / Print Report'
                      : 'Process / Enter Results'}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
