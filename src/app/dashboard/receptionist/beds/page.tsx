import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Bed,
  Building2,
  Search,
  Filter,
  CheckCircle2,
  Ban,
  Activity,
  Wrench,
  Layers,
  Info,
  AlertCircle,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getBedsWithWard } from '@/lib/wards/queries'
import {
  BED_STATUSES,
  BED_STATUS_META,
  formatLabel,
} from '@/lib/wards/utils'
import { BedStatusBadge } from '@/components/wards/bed-status-badge'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Bed Availability',
}

const BASE_PATH = '/dashboard/receptionist/beds'

type PageProps = {
  searchParams: Promise<{
    q?: string
    ward?: string
    status?: string
  }>
}

export default function ReceptionistBedsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-24 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-72 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading hospital bed availability...
          </p>
        </div>
      }
    >
      <ReceptionistBedsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function ReceptionistBedsContent({ searchParams }: PageProps) {
  await requirePageAuth(BASE_PATH)

  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const wardId = typeof params.ward === 'string' ? params.ward.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''

  let data: Awaited<ReturnType<typeof getBedsWithWard>> | null = null
  let errorMessage = ''

  try {
    data = await getBedsWithWard({
      search,
      wardId,
      status,
    })
  } catch {
    errorMessage =
      'Unable to load hospital bed availability right now. Please refresh and try again.'
  }

  const hasFilters = Boolean(
    data?.filters.search || data?.filters.wardId || data?.filters.status
  )

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/receptionist"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to reception overview
      </Link>

      {/* Page Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <Bed className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Hospital Bed Availability
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live ward-wise bed capacity and admission readiness across the
                hospital.
              </p>
            </div>
          </div>

          <Link
            href={`${BASE_PATH}?status=AVAILABLE`}
            className="premium-button inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm"
          >
            <CheckCircle2 className="h-4 w-4" />
            Show Available Only
          </Link>
        </div>
      </div>

      {/* Stage 5 Scope Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
        <div>
          <p className="text-sm font-semibold text-sky-900">
            Read-only availability lookup
          </p>
          <p className="mt-0.5 text-xs text-sky-800">
            Use this directory to check available beds by ward before initiating
            patient admissions. Direct patient admission and bed assignment will
            be enabled in the Admissions module.
          </p>
        </div>
      </div>

      {/* Hospital Summary Stats */}
      {data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="premium-card p-5">
            <div className="flex items-center gap-3">
              <div className="premium-icon bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Available Beds
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums text-emerald-800">
                  {data.summary.availableBeds}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  of {data.summary.totalBeds} configured beds
                </p>
              </div>
            </div>
          </div>

          <div className="premium-card p-5">
            <div className="flex items-center gap-3">
              <div className="premium-icon bg-rose-50 text-rose-700">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Occupied Beds
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums text-rose-800">
                  {data.summary.occupiedBeds}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {data.summary.occupancyPercentage}% occupancy
                </p>
              </div>
            </div>
          </div>

          <div className="premium-card p-5">
            <div className="flex items-center gap-3">
              <div className="premium-icon bg-amber-50 text-amber-700">
                <Wrench className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Reserved / Maint.
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums">
                  {data.summary.reservedBeds} / {data.summary.maintenanceBeds}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Unavailable for admission
                </p>
              </div>
            </div>
          </div>

          <div className="premium-card p-5">
            <div className="flex items-center gap-3">
              <div className="premium-icon bg-sky-50 text-sky-700">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Active Wards
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums">
                  {data.summary.activeWards}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {data.summary.totalDeclaredCapacity} total capacity
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ward-wise Capacity Summary */}
      {data && data.wards.length > 0 && (
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Ward-Wise Capacity Summary
            </h2>
            <p className="text-xs text-muted-foreground">
              Select a ward to filter beds
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.wards.map((ward) => {
              const isSelected = data.filters.wardId === ward.id
              const hasOpenBed = ward.is_active && ward.stats.availableBeds > 0

              return (
                <Link
                  key={ward.id}
                  href={
                    isSelected ? BASE_PATH : `${BASE_PATH}?ward=${ward.id}`
                  }
                  className={`premium-card block p-5 transition-all ${
                    isSelected
                      ? 'border-teal-600 ring-2 ring-teal-600/20'
                      : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#0F172A]">
                        {ward.name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {ward.department_name}
                        {ward.floor ? ` · ${ward.floor}` : ''}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        !ward.is_active
                          ? 'bg-slate-100 text-slate-600'
                          : hasOpenBed
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {!ward.is_active
                        ? 'Inactive'
                        : hasOpenBed
                          ? `${ward.stats.availableBeds} Open`
                          : 'No Open Beds'}
                    </span>
                  </div>

                  {/* Occupancy bar */}
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>
                        {ward.stats.configuredBeds} / {ward.total_beds} beds
                        configured
                      </span>
                      <span className="font-semibold text-foreground">
                        {ward.stats.occupancyPercentage}% occupied
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all"
                        style={{
                          width: `${Math.min(100, ward.stats.occupancyPercentage)}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
                      Avail: {ward.stats.availableBeds}
                    </span>
                    <span className="rounded-md bg-rose-50 px-2 py-0.5 font-medium text-rose-800">
                      Occ: {ward.stats.occupiedBeds}
                    </span>
                    <span className="rounded-md bg-sky-50 px-2 py-0.5 font-medium text-sky-800">
                      Res: {ward.stats.reservedBeds}
                    </span>
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                      Maint: {ward.stats.maintenanceBeds}
                    </span>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {/* Search & Bed Directory */}
      <div className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12">
              <div className="relative lg:col-span-5">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  aria-label="Search beds"
                  defaultValue={data?.filters.search ?? search}
                  maxLength={100}
                  placeholder="Search by bed number, bed type, ward, or floor..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="lg:col-span-4">
                <select
                  name="ward"
                  aria-label="Filter by ward"
                  defaultValue={data?.filters.wardId ?? ''}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Wards</option>
                  {(data?.wards ?? []).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.stats.availableBeds} available)
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <select
                  name="status"
                  aria-label="Filter by availability status"
                  defaultValue={data?.filters.status ?? ''}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Statuses</option>
                  {BED_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {BED_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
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

              {data && (
                <p className="text-xs text-muted-foreground">
                  Showing {data.beds.length} of {data.allBeds.length} beds
                </p>
              )}
            </div>
          </form>
        </div>

        {/* Error State */}
        {errorMessage && (
          <div
            role="alert"
            className="m-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Empty State */}
        {data && data.beds.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Bed className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">No beds found</h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'Try clearing or adjusting your ward, status, or search filters.'
                : 'No beds have been configured in the hospital wards yet.'}
            </p>
          </div>
        )}

        {/* Bed Availability Table */}
        {data && data.beds.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Bed
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Ward &amp; Department
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Floor
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Admission Availability
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.beds.map((bed) => {
                  const readyForAdmission =
                    bed.ward_is_active &&
                    bed.status === 'AVAILABLE' &&
                    !bed.has_active_admission

                  return (
                    <tr
                      key={bed.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              readyForAdmission
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <Bed className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="font-mono font-semibold text-[#0F172A]">
                              {bed.bed_number}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {formatLabel(bed.bed_type)}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[#0F172A]">
                            {bed.ward_name}
                          </span>
                          {!bed.ward_is_active && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              Inactive
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {bed.department_name} · {formatLabel(bed.ward_type)}
                        </p>
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5 text-slate-400" />
                          {bed.ward_floor || 'Not specified'}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <BedStatusBadge status={bed.status} />
                      </td>

                      <td className="px-5 py-4">
                        {readyForAdmission ? (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Available for Admission
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                            <Ban className="h-3.5 w-3.5 text-rose-600" />
                            {!bed.ward_is_active
                              ? 'Unavailable — Ward Inactive'
                              : bed.has_active_admission
                                ? 'Unavailable — Active Admission'
                                : BED_STATUS_META[bed.status].availabilityLabel}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
