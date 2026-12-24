import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Bed,
  Building2,
  Search,
  Filter,
  CheckCircle2,
  Activity,
  Heart,
  ShieldCheck,
  Layers,
  Lock,
  AlertCircle,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getNurseDepartmentScope,
  getWardsWithStats,
  type NurseDepartmentScope,
} from '@/lib/wards/queries'
import {
  BED_STATUSES,
  BED_STATUS_META,
  formatISTDateTimeShort,
  formatLabel,
} from '@/lib/wards/utils'
import { BedStatusBadge } from '@/components/wards/bed-status-badge'
import { BedStatusActions } from '@/components/wards/bed-status-actions'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Ward & Bed Management',
}

const BASE_PATH = '/dashboard/nurse/wards'

type PageProps = {
  searchParams: Promise<{
    q?: string
    ward?: string
    status?: string
  }>
}

export default function NurseWardsPage({ searchParams }: PageProps) {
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
            Loading ward occupancy and bed status...
          </p>
        </div>
      }
    >
      <NurseWardsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function NurseWardsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)

  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const selectedWardId =
    typeof params.ward === 'string' ? params.ward.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''

  let data: Awaited<ReturnType<typeof getWardsWithStats>> | null = null
  let scope: NurseDepartmentScope = {
    canMutateAllWards: false,
    assignedDepartmentId: null,
    assignedDepartmentName: null,
  }
  let errorMessage = ''

  try {
    const [wardsRes, scopeRes] = await Promise.all([
      getWardsWithStats({
        search,
        bedStatus: status,
        activeState: 'active',
      }),
      getNurseDepartmentScope(),
    ])
    data = wardsRes
    scope = scopeRes
  } catch {
    errorMessage =
      'Unable to load ward and bed information right now. Please refresh and try again.'
  }

  const displayedWards =
    data && selectedWardId
      ? data.wards.filter((w) => w.id === selectedWardId)
      : (data?.wards ?? [])

  const activeWardsList =
    data?.allWards.filter((w) => w.is_active) ?? []

  const hasFilters = Boolean(
    data?.filters.search || selectedWardId || data?.filters.bedStatus
  )

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/nurse"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to nursing overview
      </Link>

      {/* Page Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <Bed className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Ward &amp; Bed Status
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {user.profile.full_name} · Monitor ward occupancy and manage
                operational bed readiness.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Authorized Permissions Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="text-sm font-semibold text-teal-900">
            {scope.canMutateAllWards
              ? 'Administrator ward view & bed status controls'
              : scope.assignedDepartmentName
                ? `Operational bed controls scoped to ${scope.assignedDepartmentName}`
                : 'Read-only ward visibility (no department assigned)'}
          </p>
          <p className="mt-0.5 text-xs text-teal-800">
            {scope.canMutateAllWards
              ? 'Operational bed status controls are enabled for non-occupied beds across all active wards. Occupied beds with active admissions remain locked.'
              : scope.assignedDepartmentName
                ? `You can update non-occupied bed status (Available, Reserved, Maintenance) for active wards in ${scope.assignedDepartmentName}. Other departments are read-only, and occupied beds remain locked.`
                : 'Your staff profile does not have an active department assigned yet. Bed status controls remain read-only until an administrator assigns your department.'}
          </p>
        </div>
      </div>

      {/* Nursing Summary Stats */}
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
                  of {data.summary.totalBeds} configured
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
              <div className="premium-icon bg-orange-50 text-orange-700">
                <Heart className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Active Admissions
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums">
                  {data.summary.activeAdmissions}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Across {data.summary.activeWards} active wards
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
                  Reserved / Maint.
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums">
                  {data.summary.reservedBeds} / {data.summary.maintenanceBeds}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Operational holds
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="premium-card p-5">
        <form action={BASE_PATH} method="get" className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12">
            <div className="relative lg:col-span-5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                name="q"
                aria-label="Search wards or beds"
                defaultValue={data?.filters.search ?? search}
                maxLength={100}
                placeholder="Search ward name, floor, or bed number..."
                className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
              />
            </div>

            <div className="lg:col-span-4">
              <select
                name="ward"
                aria-label="Filter by ward"
                defaultValue={selectedWardId}
                className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
              >
                <option value="">All Active Wards</option>
                {activeWardsList.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.stats.occupancyPercentage}% occupied)
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <select
                name="status"
                aria-label="Filter by bed status"
                defaultValue={data?.filters.bedStatus ?? ''}
                className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
              >
                <option value="">All Bed Statuses</option>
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
                Showing {displayedWards.length} of {activeWardsList.length}{' '}
                active wards
              </p>
            )}
          </div>
        </form>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Empty State */}
      {data && displayedWards.length === 0 && (
        <div className="premium-card flex flex-col items-center px-6 py-16 text-center">
          <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
            <Bed className="h-6 w-6" />
          </div>
          <h2 className="font-semibold text-[#0F172A]">
            No matching wards or beds
          </h2>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            {hasFilters
              ? 'Try clearing or adjusting your ward, status, or search filters.'
              : 'No active wards have been configured yet.'}
          </p>
        </div>
      )}

      {/* Ward-Wise Operational Bed Boards */}
      {data && displayedWards.length > 0 && (
        <div className="space-y-6">
          {displayedWards.map((ward) => (
            <section key={ward.id} className="premium-card overflow-hidden">
              <div className="border-b p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-[#0F172A]">
                        {ward.name}
                      </h2>
                      <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                        {formatLabel(ward.ward_type)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 text-sky-700" />
                        {ward.department_name}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3.5 w-3.5 text-teal-700" />
                        {ward.floor || 'Floor not specified'}
                      </span>
                    </div>
                  </div>

                  <div className="w-full sm:w-56">
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Occupancy</span>
                      <span className="font-bold text-[#0F172A]">
                        {ward.stats.occupiedBeds}/{ward.stats.configuredBeds} (
                        {ward.stats.occupancyPercentage}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-teal-600"
                        style={{
                          width: `${Math.min(100, ward.stats.occupancyPercentage)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
                    Available: {ward.stats.availableBeds}
                  </span>
                  <span className="rounded-lg bg-rose-50 px-2.5 py-1 font-medium text-rose-800">
                    Occupied: {ward.stats.occupiedBeds}
                  </span>
                  <span className="rounded-lg bg-sky-50 px-2.5 py-1 font-medium text-sky-800">
                    Reserved: {ward.stats.reservedBeds}
                  </span>
                  <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-medium text-amber-800">
                    Maintenance: {ward.stats.maintenanceBeds}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                    Capacity: {ward.total_beds}
                  </span>
                </div>
              </div>

              {ward.beds.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                  No beds in this ward match the current filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-5 py-3 font-medium">
                          Bed Number
                        </th>
                        <th scope="col" className="px-5 py-3 font-medium">
                          Bed Type
                        </th>
                        <th scope="col" className="px-5 py-3 font-medium">
                          Status
                        </th>
                        <th scope="col" className="px-5 py-3 font-medium">
                          Admission Record
                        </th>
                        <th scope="col" className="px-5 py-3 font-medium">
                          Operational Status Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {ward.beds.map((bed) => (
                        <tr
                          key={bed.id}
                          className="align-top transition-colors hover:bg-slate-50/70"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                                <Bed className="h-4 w-4" />
                              </div>
                              <span className="font-mono font-semibold text-[#0F172A]">
                                {bed.bed_number}
                              </span>
                            </div>
                          </td>

                          <td className="px-5 py-3.5 text-xs text-muted-foreground">
                            {formatLabel(bed.bed_type)}
                          </td>

                          <td className="px-5 py-3.5">
                            <BedStatusBadge status={bed.status} />
                          </td>

                          <td className="px-5 py-3.5 text-xs">
                            {bed.has_active_admission ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-rose-700">
                                <Lock className="h-3.5 w-3.5 shrink-0" />
                                Active admission
                                {bed.active_admitted_at
                                  ? ` · ${formatISTDateTimeShort(bed.active_admitted_at)}`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                No active admission
                              </span>
                            )}
                          </td>

                          <td className="px-5 py-3.5">
                            {scope.canMutateAllWards ||
                            (scope.assignedDepartmentId !== null &&
                              ward.department_id ===
                                scope.assignedDepartmentId) ? (
                              <BedStatusActions
                                bedId={bed.id}
                                currentStatus={bed.status}
                                hasActiveAdmission={bed.has_active_admission}
                                wardIsActive={bed.ward_is_active}
                              />
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-muted-foreground">
                                <Lock className="h-3.5 w-3.5 shrink-0" />
                                {scope.assignedDepartmentName
                                  ? 'Assigned department only'
                                  : 'Department unassigned'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
