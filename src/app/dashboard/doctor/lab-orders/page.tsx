import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Eye,
  Filter,
  FlaskConical,
  Plus,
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
import { EncounterTypeBadge } from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Doctor Laboratory Orders',
}

const BASE_PATH = '/dashboard/doctor/lab-orders'

type PageProps = {
  searchParams: Promise<{
    q?: string
    status?: string
  }>
}

export default function DoctorLabOrdersPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-24 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading laboratory orders...
          </p>
        </div>
      }
    >
      <DoctorLabOrdersContent searchParams={searchParams} />
    </Suspense>
  )
}

async function DoctorLabOrdersContent({ searchParams }: PageProps) {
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
  const canOrder = PERMISSIONS.canOrderLabTests.includes(user.profile.role)
  const hasFilters = Boolean(search || status)

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/doctor"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to clinical overview
      </Link>

      {/* Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-blue-50 text-blue-700">
              <FlaskConical className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Laboratory Orders
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Dr. {user.profile.full_name} · Order diagnostic tests and track
                completed laboratory reports.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/doctor/encounters"
              className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Stethoscope className="h-3.5 w-3.5" />
              Encounters
            </Link>
            {canOrder && (
              <Link
                href="/dashboard/doctor/lab-orders/new"
                className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Order Lab Tests
              </Link>
            )}
          </div>
        </div>
      </div>

      {!canOrder && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <div>
            <p className="text-sm font-semibold text-teal-900">
              Administrator Read-Only Laboratory Orders Overview
            </p>
            <p className="mt-0.5 text-xs text-teal-800">
              Only authorized doctor accounts can place clinical laboratory test
              orders.
            </p>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Total Orders
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#0F172A]">
            {stats ? stats.totalOrders : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {stats ? `${stats.ordersToday} ordered today` : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Pending / In Progress
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
            {stats ? stats.pendingOrders + stats.inProgressOrders : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {stats
              ? `${stats.pendingOrders} pending · ${stats.inProgressOrders} processing`
              : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Completed Reports
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
            {stats ? stats.completedOrders : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            All ordered tests finalized
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Critical Results
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-rose-700">
            {stats ? stats.criticalResults : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Finalized critical values
          </p>
        </div>
      </div>

      {/* Filters & Table */}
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
                  placeholder="Search patient name, MRN, test name, or order ID..."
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
              <FlaskConical className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              No laboratory orders found
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'No laboratory orders match your current search or status filter.'
                : 'Laboratory tests ordered during your clinical consultations will appear here.'}
            </p>
            {canOrder && !hasFilters && (
              <Link
                href="/dashboard/doctor/lab-orders/new"
                className="premium-button mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Order Laboratory Tests
              </Link>
            )}
          </div>
        )}

        {data && orders.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Order
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Patient
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Requested Tests
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Consultation
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-medium">
                    Report
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {orders.map((order) => (
                  <tr
                    key={order.lab_order_id}
                    className="align-top transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-4 text-xs">
                      <p className="font-mono font-semibold text-[#0F172A]">
                        {formatLabOrderCode(order.lab_order_id)}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {formatLabISTDateTime(order.ordered_at)} IST
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex items-start gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                          <UserRound className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#0F172A]">
                            {order.patient_name}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {order.patient_mrn}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4 text-xs">
                      <p className="font-semibold text-[#0F172A]">
                        {order.finalized_count}/{order.test_count} finalized
                      </p>
                      <p className="mt-0.5 line-clamp-2 max-w-xs text-[11px] text-muted-foreground">
                        {order.test_names || '—'}
                      </p>
                      {order.critical_count > 0 && (
                        <span className="mt-1 inline-block rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          {order.critical_count} Critical
                        </span>
                      )}
                    </td>

                    <td className="px-5 py-4 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <EncounterTypeBadge
                          type={order.encounter_type}
                          compact
                        />
                        <Link
                          href={`/dashboard/doctor/encounters/${order.encounter_id}`}
                          className="font-mono text-[11px] font-medium text-brand-primary hover:underline"
                        >
                          {order.encounter_id.slice(0, 8).toUpperCase()}
                        </Link>
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <LabOrderStatusBadge status={order.status} />
                    </td>

                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/dashboard/doctor/lab-orders/${order.lab_order_id}`}
                        className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
