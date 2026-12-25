import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Eye,
  Filter,
  FlaskConical,
  Search,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  getLabOrderDetail,
  getLabOrders,
  getLabResults,
} from '@/lib/laboratory/queries'
import {
  formatLabISTDateTime,
  formatLabOrderCode,
  LAB_RESULT_STATUS_META,
  LAB_RESULT_STATUSES,
} from '@/lib/laboratory/utils'
import { LabResultStatusBadge } from '@/components/laboratory/lab-badges'
import { LabResultEntryCard } from '@/components/laboratory/lab-result-entry-card'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Laboratory Results',
}

const BASE_PATH = '/dashboard/lab/results'

type PageProps = {
  searchParams: Promise<{
    order?: string
    q?: string
    status?: string
  }>
}

export default function LabResultsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-72 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading laboratory results workspace...
          </p>
        </div>
      }
    >
      <LabResultsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function LabResultsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const selectedOrderParam =
    typeof params.order === 'string' ? params.order.trim() : ''
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''
  const isLabStaff = PERMISSIONS.canProcessLabOrders.includes(user.profile.role)

  let activeOrders: Awaited<ReturnType<typeof getLabOrders>>['orders'] = []
  let finalizedResults: Awaited<ReturnType<typeof getLabResults>> = []
  let selectedDetail: Awaited<ReturnType<typeof getLabOrderDetail>> = null
  let errorMessage = ''

  try {
    const [ordersRes, resultsRes] = await Promise.all([
      getLabOrders(),
      getLabResults({
        onlyFinalized: true,
        status: status || undefined,
        search: search || undefined,
      }),
    ])

    activeOrders = ordersRes.orders.filter(
      (o) => o.status === 'PENDING' || o.status === 'IN_PROGRESS'
    )
    finalizedResults = resultsRes

    const targetOrderId =
      selectedOrderParam || activeOrders[0]?.lab_order_id || ''

    if (targetOrderId) {
      selectedDetail = await getLabOrderDetail(targetOrderId)
    }
  } catch {
    errorMessage =
      'Unable to load laboratory results right now. Ensure migration 027 is applied and refresh.'
  }

  const hasFilters = Boolean(search || status)

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/lab"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to laboratory overview
      </Link>

      {/* Header */}
      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-blue-50 text-blue-700">
            <FlaskConical className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Laboratory Results &amp; Verification
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {user.profile.full_name} · Record observed diagnostic values,
              finalize verified results, and review completed test history.
            </p>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Active Order Result Entry Section */}
      <section className="premium-card p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Record Results for Active Orders ({activeOrders.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Select an active pending or in-progress order to record and
              finalize test results.
            </p>
          </div>

          {activeOrders.length > 0 && (
            <form action={BASE_PATH} method="get" className="flex items-center gap-2">
              {search && <input type="hidden" name="q" value={search} />}
              {status && <input type="hidden" name="status" value={status} />}
              <select
                name="order"
                defaultValue={selectedDetail?.order.lab_order_id ?? ''}
                className="premium-input border bg-background px-3 py-2 text-xs outline-none"
              >
                {activeOrders.map((o) => (
                  <option key={o.lab_order_id} value={o.lab_order_id}>
                    {formatLabOrderCode(o.lab_order_id)} — {o.patient_name} (
                    {o.finalized_count}/{o.test_count})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="premium-button-outline px-3 py-2 text-xs"
              >
                Load Order
              </button>
            </form>
          )}
        </div>

        {!selectedDetail ? (
          <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-10 text-center text-xs text-muted-foreground">
            There are currently no pending or in-progress orders awaiting result
            entry.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-slate-50/80 px-4 py-3 text-xs">
              <div>
                <span className="font-mono font-bold text-[#0F172A]">
                  {formatLabOrderCode(selectedDetail.order.lab_order_id)}
                </span>{' '}
                · <strong>{selectedDetail.order.patient_name}</strong> (
                {selectedDetail.order.patient_mrn}) · Ordered by Dr.{' '}
                {selectedDetail.order.doctor_name}
              </div>
              <Link
                href={`/dashboard/lab/orders/${selectedDetail.order.lab_order_id}`}
                className="font-medium text-brand-primary hover:underline"
              >
                Open Full Order &amp; Report
              </Link>
            </div>

            <div className="space-y-3">
              {selectedDetail.results.map((res) => (
                <LabResultEntryCard
                  key={res.result_id}
                  result={res}
                  canRecord={isLabStaff}
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Finalized Results History */}
      <section className="premium-card overflow-hidden">
        <div className="border-b p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Completed Results History ({finalizedResults.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Permanent history of finalized laboratory test results.
            </p>
          </div>

          <form action={BASE_PATH} method="get" className="space-y-3">
            {selectedOrderParam && (
              <input type="hidden" name="order" value={selectedOrderParam} />
            )}
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-8">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  defaultValue={search}
                  maxLength={100}
                  placeholder="Search patient name, MRN, test name, code, value, or lab staff..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-4">
                <select
                  name="status"
                  defaultValue={status}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Result Classifications</option>
                  {LAB_RESULT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {LAB_RESULT_STATUS_META[st].label}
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

        {finalizedResults.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <div className="premium-icon mb-3 bg-slate-100 text-slate-500">
              <FlaskConical className="h-6 w-6" />
            </div>
            <h3 className="font-semibold text-[#0F172A]">
              No finalized results found
            </h3>
            <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
              {hasFilters
                ? 'No finalized results match your search or classification filter.'
                : 'Finalized laboratory test results will appear here.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Patient
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Test
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Result &amp; Reference
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Classification
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Verified By / Time
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Report
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {finalizedResults.map((res) => (
                  <tr key={res.result_id} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#0F172A]">
                        {res.patient_name}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {res.patient_mrn}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#0F172A]">
                        {res.test_name}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {res.test_code} · {formatLabOrderCode(res.lab_order_id)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-bold text-[#0F172A]">
                        {res.value} {res.unit ?? ''}
                      </p>
                      {res.catalog_normal_range && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Ref: {res.catalog_normal_range}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <LabResultStatusBadge status={res.status} isFinalized />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-muted-foreground">
                      <p className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                        <UserRound className="h-3 w-3 text-slate-400" />
                        {res.interpreted_by_name ?? 'Lab Staff'}
                      </p>
                      {res.resulted_at && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px]">
                          <Clock className="h-3 w-3" />
                          {formatLabISTDateTime(res.resulted_at)} IST
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/dashboard/lab/orders/${res.lab_order_id}`}
                        className="premium-button-outline inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Report
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
