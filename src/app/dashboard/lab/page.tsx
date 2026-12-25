import Link from 'next/link'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  FlaskConical,
  ListChecks,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getLabDashboardStats,
  getLabOrders,
  getLabResults,
} from '@/lib/laboratory/queries'
import {
  formatLabISTDateTime,
  formatLabOrderCode,
} from '@/lib/laboratory/utils'
import { StatCard } from '@/components/dashboard/shell'
import {
  LabOrderStatusBadge,
  LabResultStatusBadge,
} from '@/components/laboratory/lab-badges'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Lab Dashboard' }

export default async function LabDashboardPage() {
  const user = await requirePageAuth('/dashboard/lab')

  const [stats, recentOrdersData, recentFinalizedResults] = await Promise.all([
    getLabDashboardStats().catch(() => null),
    getLabOrders()
      .then((res) => res.orders.slice(0, 5))
      .catch(() => []),
    getLabResults({ onlyFinalized: true })
      .then((rows) => rows.slice(0, 5))
      .catch(() => []),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">
          Laboratory Overview
        </h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Welcome, {user.profile.full_name}. Here&apos;s the live laboratory
          order queue and result summary.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Total Requests"
          value={stats ? stats.totalOrders : '—'}
          icon={ClipboardList}
          note={stats ? `${stats.ordersToday} ordered today` : 'Apply migration 027'}
        />
        <StatCard
          label="Pending / Sample Receipt"
          value={stats ? stats.pendingOrders : '—'}
          icon={Clock}
          bg="bg-amber-100"
          color="text-amber-700"
          note={stats ? `${stats.pendingResults} pending tests` : '—'}
        />
        <StatCard
          label="In Progress"
          value={stats ? stats.inProgressOrders : '—'}
          icon={Activity}
          bg="bg-sky-100"
          color="text-sky-700"
          note="Samples processing"
        />
        <StatCard
          label="Completed Orders"
          value={stats ? stats.completedOrders : '—'}
          icon={CheckCircle2}
          bg="bg-green-100"
          color="text-green-700"
          note={
            stats ? `${stats.finalizedResultsToday} results today` : '—'
          }
        />
        <StatCard
          label="Critical Results"
          value={stats ? stats.criticalResults : '—'}
          icon={FlaskConical}
          bg="bg-red-100"
          color="text-[#DC2626]"
          note={stats ? `${stats.activeTests} active catalog tests` : '—'}
        />
      </div>

      {/* Recent Laboratory Activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recent Orders Queue */}
        <section className="premium-card overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <ClipboardList className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Recent Laboratory Orders
                </h2>
                <p className="text-xs text-muted-foreground">
                  Pending and active diagnostic requests
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/lab/orders"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-primary hover:underline"
            >
              Open Queue
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentOrdersData.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted-foreground">
              No laboratory orders found yet.
            </div>
          ) : (
            <div className="divide-y">
              {recentOrdersData.map((order) => (
                <Link
                  key={order.lab_order_id}
                  href={`/dashboard/lab/orders/${order.lab_order_id}`}
                  className="block px-5 py-3.5 transition-colors hover:bg-slate-50/70"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0F172A]">
                        {formatLabOrderCode(order.lab_order_id)}
                      </span>
                      <LabOrderStatusBadge status={order.status} />
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {formatLabISTDateTime(order.ordered_at)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#0F172A]">
                    {order.patient_name}{' '}
                    <span className="font-mono font-normal text-muted-foreground">
                      ({order.patient_mrn})
                    </span>
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                    {order.finalized_count}/{order.test_count} finalized ·{' '}
                    {order.test_names}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recent Finalized Results */}
        <section className="premium-card overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <FlaskConical className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Recent Finalized Results
                </h2>
                <p className="text-xs text-muted-foreground">
                  Latest verified diagnostic observations
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/lab/results"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-primary hover:underline"
            >
              Open Results
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentFinalizedResults.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted-foreground">
              No finalized laboratory results recorded yet.
            </div>
          ) : (
            <div className="divide-y">
              {recentFinalizedResults.map((res) => (
                <Link
                  key={res.result_id}
                  href={`/dashboard/lab/orders/${res.lab_order_id}`}
                  className="block px-5 py-3.5 transition-colors hover:bg-slate-50/70"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0F172A]">
                      {res.test_name}{' '}
                      <span className="font-mono font-normal text-muted-foreground">
                        ({res.test_code})
                      </span>
                    </p>
                    <LabResultStatusBadge status={res.status} isFinalized />
                  </div>
                  <p className="mt-1 text-xs text-slate-700">
                    {res.patient_name} ({res.patient_mrn}) ·{' '}
                    <strong>
                      {res.value} {res.unit ?? ''}
                    </strong>
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <UserRound className="h-3 w-3" />
                    {res.interpreted_by_name ?? 'Lab Staff'}
                    {res.resulted_at
                      ? ` · ${formatLabISTDateTime(res.resulted_at)}`
                      : ''}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Laboratory Modules */}
      <div>
        <h2 className="mb-3 text-sm font-semibold text-[#0F172A]">
          Laboratory Modules
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                <ClipboardList className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Lab Order Queue
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Accept pending orders, mark samples in progress, and open orders
                for test processing.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/lab/orders"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Order Queue
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                <FlaskConical className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Results &amp; Reports
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Enter observed test values, finalize verified results, and print
                completed diagnostic reports.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/lab/results"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Results
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <ListChecks className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Laboratory Test Catalog
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Browse active and inactive laboratory tests, reference units,
                and turnaround times.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/lab/tests"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Test Catalog
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
