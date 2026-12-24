import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Heart,
  Bed,
  Building2,
  Stethoscope,
  Clock,
  ShieldCheck,
  AlertCircle,
  Search,
  Filter,
  UserRound,
  ArrowRight,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getAdmissions } from '@/lib/admissions/queries'
import {
  getNurseDepartmentScope,
  type NurseDepartmentScope,
} from '@/lib/wards/queries'
import {
  formatAdmissionISTDateTime,
  formatStayDuration,
} from '@/lib/admissions/utils'
import { AdmissionStatusBadge } from '@/components/admissions/admission-status-badge'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Assigned Admitted Patients',
}

const BASE_PATH = '/dashboard/nurse/patients'

type PageProps = {
  searchParams: Promise<{
    q?: string
    ward?: string
  }>
}

export default function NursePatientsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-24 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading assigned admitted patients...
          </p>
        </div>
      }
    >
      <NursePatientsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function NursePatientsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)

  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const wardId = typeof params.ward === 'string' ? params.ward.trim() : ''

  let data: Awaited<ReturnType<typeof getAdmissions>> | null = null
  let scope: NurseDepartmentScope = {
    canMutateAllWards: false,
    assignedDepartmentId: null,
    assignedDepartmentName: null,
  }
  let errorMessage = ''

  try {
    const [admRes, scopeRes] = await Promise.all([
      getAdmissions({ search, wardId, status: 'ADMITTED' }),
      getNurseDepartmentScope(),
    ])
    data = admRes
    scope = scopeRes
  } catch {
    errorMessage =
      'Unable to load admitted patients right now. Ensure migration 023 is applied and refresh.'
  }

  const activeAdmissions = data?.activeAdmissions ?? []
  const allActive = (data?.allAdmissions ?? []).filter(
    (a) => a.status === 'ADMITTED'
  )

  const wardMap = new Map<string, string>()
  for (const adm of allActive) {
    wardMap.set(adm.ward_id, adm.ward_name)
  }
  const wardOptions = Array.from(wardMap.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const hasFilters = Boolean(search || wardId)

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
            <div className="premium-icon bg-rose-50 text-rose-700">
              <Heart className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Admitted Patients
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {user.profile.full_name} · Currently admitted patients in your
                authorized nursing scope.
              </p>
            </div>
          </div>

          <Link
            href="/dashboard/nurse/wards"
            className="premium-button-outline inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs"
          >
            <Bed className="h-4 w-4" />
            Ward &amp; Bed Board
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Least-Privilege Scope Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="text-sm font-semibold text-teal-900">
            {scope.canMutateAllWards
              ? 'Administrator inpatient overview'
              : scope.assignedDepartmentName
                ? `Scoped to assigned department: ${scope.assignedDepartmentName}`
                : 'No department assigned to your staff profile'}
          </p>
          <p className="mt-0.5 text-xs text-teal-800">
            {scope.canMutateAllWards
              ? 'Viewing active admissions across all departments.'
              : scope.assignedDepartmentName
                ? `Showing only currently admitted patients in ${scope.assignedDepartmentName} with minimal necessary clinical and bed details.`
                : 'An administrator must assign an active department to your staff profile before admitted patients in your ward appear here.'}
          </p>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-rose-50 text-rose-700">
              <Heart className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Admitted in Scope
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? data.stats.activeCount : '—'}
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
                Assigned Department
              </p>
              <p className="mt-0.5 truncate text-base font-bold text-[#0F172A]">
                {scope.canMutateAllWards
                  ? 'All Departments'
                  : scope.assignedDepartmentName || 'Unassigned'}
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
                Wards with Inpatients
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? wardOptions.length : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Directory */}
      <div className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-7">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  defaultValue={search}
                  maxLength={100}
                  placeholder="Search patient name, MRN, bed number, or doctor..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-5">
                <select
                  name="ward"
                  defaultValue={wardId}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Authorized Wards</option>
                  {wardOptions.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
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
        {data && activeAdmissions.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Heart className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              No active admitted patients found
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {!scope.canMutateAllWards && !scope.assignedDepartmentId
                ? 'Your staff profile does not have a department assigned yet.'
                : hasFilters
                  ? 'No admitted patients match your current search or ward filter.'
                  : 'There are currently no admitted patients in your assigned department.'}
            </p>
          </div>
        )}

        {/* Admitted Patients Table (Minimal Necessary Info Only) */}
        {data && activeAdmissions.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Patient
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Ward &amp; Bed
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Attending Doctor
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Admitted (IST)
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {activeAdmissions.map((adm) => (
                  <tr
                    key={adm.admission_id}
                    className="align-top transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                          <UserRound className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="font-semibold text-[#0F172A]">
                            {adm.patient_name}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-mono text-muted-foreground">
                              {adm.patient_mrn}
                            </span>
                            <span className="capitalize text-muted-foreground">
                              · {adm.patient_gender.toLowerCase()}
                            </span>
                            {adm.patient_blood_group && (
                              <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                                {adm.patient_blood_group}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-2 max-w-xs text-xs text-muted-foreground">
                            {adm.admission_reason}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4 text-xs">
                      <p className="font-semibold text-[#0F172A]">
                        {adm.ward_name}
                      </p>
                      <p className="mt-0.5 font-mono text-teal-800">
                        Bed {adm.bed_number}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        {adm.department_name}
                        {adm.ward_floor ? ` · ${adm.ward_floor}` : ''}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                        <Stethoscope className="h-3.5 w-3.5 text-sky-700" />
                        Dr. {adm.doctor_name}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-xs">
                      <p className="inline-flex items-center gap-1 font-medium text-foreground">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {formatAdmissionISTDateTime(adm.admitted_at)}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        Stay:{' '}
                        {formatStayDuration(
                          adm.admitted_at,
                          null,
                          data.serverNowIso
                        )}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <AdmissionStatusBadge status={adm.status} />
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
