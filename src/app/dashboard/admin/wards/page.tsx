import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Bed,
  Building2,
  Search,
  Filter,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Activity,
  Wrench,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getActiveDepartments,
  getWardsWithStats,
} from '@/lib/wards/queries'
import {
  BED_STATUSES,
  BED_STATUS_META,
  formatLabel,
} from '@/lib/wards/utils'
import {
  AddWardPanel,
  AdminWardCard,
} from './admin-ward-manager'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Ward & Bed Management',
}

const BASE_PATH = '/dashboard/admin/wards'

type PageProps = {
  searchParams: Promise<{
    q?: string
    type?: string
    active?: string
    status?: string
  }>
}

export default function AdminWardsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[1, 2, 3, 4, 5].map((item) => (
              <div
                key={item}
                className="h-24 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-72 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading ward and bed directory...
          </p>
        </div>
      }
    >
      <AdminWardsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function AdminWardsContent({ searchParams }: PageProps) {
  await requirePageAuth(BASE_PATH)

  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const wardType = typeof params.type === 'string' ? params.type.trim() : ''
  const activeState =
    typeof params.active === 'string' ? params.active.trim() : 'all'
  const bedStatus =
    typeof params.status === 'string' ? params.status.trim() : ''

  let data: Awaited<ReturnType<typeof getWardsWithStats>> | null = null
  let departments: Awaited<ReturnType<typeof getActiveDepartments>> = []
  let errorMessage = ''

  try {
    const [wardsRes, deptsRes] = await Promise.all([
      getWardsWithStats({
        search,
        wardType,
        activeState,
        bedStatus,
      }),
      getActiveDepartments(),
    ])
    data = wardsRes
    departments = deptsRes
  } catch {
    errorMessage =
      'Unable to load ward and bed records right now. Please refresh and try again.'
  }

  const configuredCountByWard = new Map<string, number>()
  if (data) {
    for (const w of data.allWards) {
      configuredCountByWard.set(w.id, w.beds.length)
    }
  }

  const hasFilters = Boolean(
    data?.filters.search ||
      data?.filters.wardType ||
      (data?.filters.activeState && data.filters.activeState !== 'all') ||
      data?.filters.bedStatus
  )

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/admin"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to hospital overview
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
                Ward &amp; Bed Management
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure hospital wards, manage bed inventory, and monitor
                live occupancy across departments.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Integrity Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="text-sm font-semibold text-teal-900">
            Bed status integrity &amp; audit trail enforced
          </p>
          <p className="mt-0.5 text-xs text-teal-800">
            Occupied beds are strictly synchronized with active patient
            admissions and cannot be manually overwritten or freed here. Wards
            and beds are preserved rather than deleted to maintain admission
            history.
          </p>
        </div>
      </div>

      {/* Hospital Summary Stats */}
      {data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="premium-card p-5">
            <div className="flex items-center gap-3">
              <div className="premium-icon bg-sky-50 text-sky-700">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Wards
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums">
                  {data.summary.totalWards}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {data.summary.activeWards} active
                </p>
              </div>
            </div>
          </div>

          <div className="premium-card p-5">
            <div className="flex items-center gap-3">
              <div className="premium-icon bg-teal-50 text-teal-700">
                <Bed className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Configured Beds
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums">
                  {data.summary.totalBeds}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  of {data.summary.totalDeclaredCapacity} capacity
                </p>
              </div>
            </div>
          </div>

          <div className="premium-card p-5">
            <div className="flex items-center gap-3">
              <div className="premium-icon bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Available
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums text-emerald-800">
                  {data.summary.availableBeds}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Ready for admission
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
                  Occupied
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
                  Non-available holds
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Ward Control */}
      <AddWardPanel departments={departments} />

      {/* Search & Filter Bar */}
      <div className="premium-card p-5">
        <form action={BASE_PATH} method="get" className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12">
            <div className="relative lg:col-span-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                name="q"
                aria-label="Search wards or bed numbers"
                defaultValue={data?.filters.search ?? search}
                maxLength={100}
                placeholder="Search ward name, floor, or bed number..."
                className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
              />
            </div>

            <div className="lg:col-span-3">
              <select
                name="type"
                aria-label="Filter by ward type"
                defaultValue={data?.filters.wardType ?? ''}
                className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
              >
                <option value="">All Ward Types</option>
                {(data?.wardTypes ?? []).map((type) => (
                  <option key={type} value={type}>
                    {formatLabel(type)}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                name="active"
                aria-label="Filter by ward active status"
                defaultValue={data?.filters.activeState ?? 'all'}
                className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
              >
                <option value="all">All Wards</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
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
                Showing {data.wards.length} of {data.allWards.length} wards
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
      {data && data.wards.length === 0 && (
        <div className="premium-card flex flex-col items-center px-6 py-16 text-center">
          <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="font-semibold text-[#0F172A]">No wards found</h2>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            {hasFilters
              ? 'Try adjusting your search term, ward type, or bed status filter.'
              : 'Use the "Add Ward" button above to create your first hospital ward.'}
          </p>
        </div>
      )}

      {/* Ward Directory */}
      {data && data.wards.length > 0 && (
        <div className="space-y-6">
          {data.wards.map((ward) => (
            <AdminWardCard
              key={ward.id}
              ward={ward}
              departments={departments}
              totalConfiguredBedsInWard={
                configuredCountByWard.get(ward.id) ?? ward.beds.length
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
