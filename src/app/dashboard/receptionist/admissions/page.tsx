import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Bed,
  Plus,
  Search,
  Filter,
  UserRound,
  Stethoscope,
  Building2,
  Clock,
  History,
  CheckCircle2,
  ArrowRightLeft,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getAdmissions,
  getTransferTargets,
  type ActiveWardOption,
} from '@/lib/admissions/queries'
import {
  ADMISSION_STATUSES,
  ADMISSION_STATUS_META,
  formatAdmissionISTDateTime,
  formatStayDuration,
} from '@/lib/admissions/utils'
import { AdmissionStatusBadge } from '@/components/admissions/admission-status-badge'
import { TransferPatientPanel } from '@/components/admissions/transfer-panel'
import { DischargePatientPanel } from '@/components/admissions/discharge-panel'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Patient Admissions',
}

const BASE_PATH = '/dashboard/receptionist/admissions'

type PageProps = {
  searchParams: Promise<{
    q?: string
    status?: string
    ward?: string
  }>
}

export default function ReceptionistAdmissionsPage({
  searchParams,
}: PageProps) {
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
            Loading admissions directory...
          </p>
        </div>
      }
    >
      <ReceptionistAdmissionsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function ReceptionistAdmissionsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const isAdmin = user.profile.role === 'ADMIN'

  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''
  const wardId = typeof params.ward === 'string' ? params.ward.trim() : ''

  let data: Awaited<ReturnType<typeof getAdmissions>> | null = null
  let transferWards: ActiveWardOption[] = []
  let totalAvailableBeds = 0
  let errorMessage = ''

  try {
    const [admRes, targetRes] = await Promise.all([
      getAdmissions({ search, status, wardId }),
      getTransferTargets(),
    ])
    data = admRes
    transferWards = targetRes.wards
    totalAvailableBeds = targetRes.totalAvailableBeds
  } catch {
    errorMessage =
      'Unable to load admissions right now. Ensure migration 023 is applied and refresh.'
  }

  const allAdmissions = data?.allAdmissions ?? []
  const activeCount = data?.stats.activeCount ?? 0
  const dischargedCount = data?.stats.dischargedCount ?? 0
  const transferredCount = data?.stats.transferredCount ?? 0
  const totalCount = data?.stats.totalCount ?? 0

  // Build unique ward filter options from existing admissions + active wards
  const wardOptionMap = new Map<string, string>()
  for (const w of transferWards) {
    wardOptionMap.set(w.id, w.name)
  }
  for (const adm of allAdmissions) {
    if (!wardOptionMap.has(adm.ward_id)) {
      wardOptionMap.set(adm.ward_id, adm.ward_name)
    }
  }
  const wardOptions = Array.from(wardOptionMap.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const hasFilters = Boolean(
    data?.filters.search || data?.filters.status || data?.filters.wardId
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
                Patient Admissions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Admit registered patients, allocate beds, manage transfers, and
                review admission history.
              </p>
            </div>
          </div>

          <Link
            href={`${BASE_PATH}/new`}
            className="premium-button inline-flex items-center justify-center gap-2 px-5 py-3 text-sm"
          >
            <Plus className="h-4 w-4" />
            Admit Patient
          </Link>
        </div>
      </div>

      {/* Role Separation Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="text-sm font-semibold text-teal-900">
            Administrative admission &amp; transfer desk
          </p>
          <p className="mt-0.5 text-xs text-teal-800">
            Receptionists can admit registered patients to available beds and
            process authorized bed/ward transfers. Clinical discharge decisions
            are restricted to the assigned doctor or an administrator.
          </p>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <Bed className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Active Admissions
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? activeCount : '—'}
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
                Available Beds
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-emerald-800">
                {data ? totalAvailableBeds : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Transferred
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? transferredCount : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-slate-100 text-slate-700">
              <History className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Discharged
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? dischargedCount : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="premium-card p-5">
        <form action={BASE_PATH} method="get" className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12">
            <div className="relative lg:col-span-5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                name="q"
                aria-label="Search admissions"
                defaultValue={data?.filters.search ?? search}
                maxLength={100}
                placeholder="Search patient name, MRN, doctor, ward, or bed..."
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
                {wardOptions.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <select
                name="status"
                aria-label="Filter by admission status"
                defaultValue={data?.filters.status ?? ''}
                className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
              >
                <option value="">All Statuses</option>
                {ADMISSION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {ADMISSION_STATUS_META[st].label}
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
                Showing {data.admissions.length} of {totalCount} records
                {totalCount > allAdmissions.length
                  ? ` (latest ${allAdmissions.length} loaded)`
                  : ''}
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

      {/* Active Admissions Section */}
      {data &&
        (!data.filters.status || data.filters.status === 'ADMITTED') && (
          <section className="premium-card overflow-hidden">
            <div className="flex items-center justify-between border-b p-5">
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Active Admissions ({data.activeAdmissions.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Currently admitted inpatients with allocated beds.
                </p>
              </div>
            </div>

            {data.activeAdmissions.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  No active admissions
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {hasFilters
                    ? 'No currently admitted patients match your filter.'
                    : 'Use "Admit Patient" to admit a registered patient to an available bed.'}
                </p>
              </div>
            ) : (
              <div className="divide-y">
                {data.activeAdmissions.map((adm) => (
                  <div key={adm.admission_id} className="space-y-4 p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex items-start gap-3.5">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                          <UserRound className="h-5 w-5" />
                        </div>

                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/dashboard/receptionist/patients/${adm.patient_id}`}
                              prefetch={false}
                              className="font-semibold text-[#0F172A] hover:text-teal-700 hover:underline"
                            >
                              {adm.patient_name}
                            </Link>
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                              {adm.patient_mrn}
                            </span>
                            <AdmissionStatusBadge status={adm.status} />
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-medium text-foreground">
                              <Building2 className="h-3.5 w-3.5 text-teal-700" />
                              {adm.ward_name} · Bed{' '}
                              <span className="font-mono font-bold">
                                {adm.bed_number}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Stethoscope className="h-3.5 w-3.5 text-sky-700" />
                              Dr. {adm.doctor_name}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-slate-500" />
                              Admitted{' '}
                              {formatAdmissionISTDateTime(adm.admitted_at)} (
                              {formatStayDuration(
                                adm.admitted_at,
                                null,
                                data.serverNowIso
                              )}
                              )
                            </span>
                          </div>

                          <p className="text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">
                              Reason:{' '}
                            </span>
                            {adm.admission_reason}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3 pl-0 sm:pl-14">
                      <TransferPatientPanel
                        admissionId={adm.admission_id}
                        patientName={adm.patient_name}
                        currentWardName={adm.ward_name}
                        currentBedId={adm.bed_id}
                        currentBedNumber={adm.bed_number}
                        wards={transferWards}
                      />

                      {isAdmin && (
                        <DischargePatientPanel
                          admissionId={adm.admission_id}
                          patientName={adm.patient_name}
                          wardName={adm.ward_name}
                          bedNumber={adm.bed_number}
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

      {/* Admission History Section */}
      {data && data.filters.status !== 'ADMITTED' && (
        <section className="premium-card overflow-hidden">
          <div className="border-b p-5">
            <h2 className="text-base font-semibold text-[#0F172A]">
              Admission History ({data.historyAdmissions.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Completed discharges and prior transfer records preserved for
              auditability.
            </p>
          </div>

          {data.historyAdmissions.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-muted-foreground">
              No historical admission records found.
            </div>
          ) : (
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
                      Timeline (IST)
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-medium">
                      {isAdmin ? 'Summary' : 'Admission Reason'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.historyAdmissions.map((adm) => (
                    <tr
                      key={adm.admission_id}
                      className="align-top transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-4">
                        <Link
                          href={`/dashboard/receptionist/patients/${adm.patient_id}`}
                          prefetch={false}
                          className="font-semibold text-[#0F172A] hover:text-teal-700 hover:underline"
                        >
                          {adm.patient_name}
                        </Link>
                        <p className="font-mono text-xs text-muted-foreground">
                          {adm.patient_mrn}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-xs">
                        <p className="font-medium text-[#0F172A]">
                          {adm.ward_name}
                        </p>
                        <p className="font-mono text-muted-foreground">
                          Bed {adm.bed_number}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-xs">
                        <p className="font-medium text-[#0F172A]">
                          Dr. {adm.doctor_name}
                        </p>
                        <p className="text-muted-foreground">
                          {adm.department_name}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-xs">
                        <p>
                          In: {formatAdmissionISTDateTime(adm.admitted_at)}
                        </p>
                        {adm.discharged_at && (
                          <p className="text-muted-foreground">
                            Out: {formatAdmissionISTDateTime(adm.discharged_at)}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <AdmissionStatusBadge status={adm.status} />
                      </td>
                      <td className="max-w-xs px-5 py-4 text-xs text-muted-foreground">
                        {isAdmin
                          ? adm.discharge_summary?.trim() || 'Not recorded'
                          : adm.admission_reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
