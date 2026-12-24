import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Stethoscope,
  Search,
  Filter,
  CalendarDays,
  Bed,
  Clock,
  CheckCircle2,
  FileText,
  UserRound,
  AlertCircle,
  Eye,
  PenLine,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getEncounters } from '@/lib/encounters/queries'
import {
  ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_META,
  ENCOUNTER_TYPES,
  ENCOUNTER_TYPE_META,
  formatEncounterISTDateTime,
} from '@/lib/encounters/utils'
import {
  EncounterStatusBadge,
  EncounterTypeBadge,
} from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Clinical Encounters',
}

const BASE_PATH = '/dashboard/doctor/encounters'

type PageProps = {
  searchParams: Promise<{
    q?: string
    type?: string
    status?: string
    patientId?: string
  }>
}

export default function DoctorEncountersPage({ searchParams }: PageProps) {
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
          <div className="h-72 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading clinical encounters...
          </p>
        </div>
      }
    >
      <DoctorEncountersContent searchParams={searchParams} />
    </Suspense>
  )
}

async function DoctorEncountersContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const isAdminPreview = user.profile.role === 'ADMIN'

  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const type = typeof params.type === 'string' ? params.type.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''
  const patientId =
    typeof params.patientId === 'string' ? params.patientId.trim() : ''

  let data: Awaited<ReturnType<typeof getEncounters>> | null = null
  let errorMessage = ''

  try {
    data = await getEncounters({ search, type, status, patientId })
  } catch {
    errorMessage =
      'Unable to load clinical encounters right now. Ensure migration 024 is applied and refresh.'
  }

  const hasFilters = Boolean(
    data?.filters.search ||
      data?.filters.type ||
      data?.filters.status ||
      data?.filters.patientId
  )

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/doctor"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to clinical overview
      </Link>

      {/* Page Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <Stethoscope className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Clinical Encounters
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Dr. {user.profile.full_name} · Manage OPD and IPD consultation
                records, diagnoses, and treatment plans.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/doctor/appointments"
              className="premium-button inline-flex items-center gap-1.5 px-4 py-2.5 text-xs"
            >
              <CalendarDays className="h-4 w-4" />
              Start from OPD Queue
            </Link>
            <Link
              href="/dashboard/doctor/admissions"
              className="premium-button-outline inline-flex items-center gap-1.5 px-4 py-2.5 text-xs"
            >
              <Bed className="h-4 w-4" />
              Start from IPD Admissions
            </Link>
          </div>
        </div>
      </div>

      {/* Exact Uncapped Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-amber-50 text-amber-700">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Open Consultations
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? data.counts.open : '—'}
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
                Completed Consultations
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? data.counts.completed : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Total Encounters
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? data.counts.total : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar & Directory */}
      <div className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <form action={BASE_PATH} method="get" className="space-y-3">
            {data?.filters.patientId && (
              <input
                type="hidden"
                name="patientId"
                value={data.filters.patientId}
              />
            )}

            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12">
              <div className="relative lg:col-span-6">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  aria-label="Search encounters"
                  defaultValue={data?.filters.search ?? search}
                  maxLength={100}
                  placeholder="Search patient name, MRN, complaint, diagnosis, or ward..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="lg:col-span-3">
                <select
                  name="type"
                  aria-label="Filter by encounter type"
                  defaultValue={data?.filters.type ?? ''}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Classifications</option>
                  {ENCOUNTER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {ENCOUNTER_TYPE_META[t].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <select
                  name="status"
                  aria-label="Filter by encounter status"
                  defaultValue={data?.filters.status ?? ''}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Statuses</option>
                  {ENCOUNTER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {ENCOUNTER_STATUS_META[st].label}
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
                  Showing {data.encounters.length} of {data.counts.total}{' '}
                  encounters
                  {data.counts.total > data.allEncounters.length
                    ? ` (latest ${data.allEncounters.length} loaded)`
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
            className="m-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Empty State */}
        {data && data.encounters.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Stethoscope className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              No clinical encounters found
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'Try clearing or adjusting your search term, classification, or status filter.'
                : 'Start a consultation from your Appointment Queue (OPD) or Admitted Patients (IPD).'}
            </p>
          </div>
        )}

        {/* Encounters Table */}
        {data && data.encounters.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Patient
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Type &amp; Context
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Clinical Summary
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Started (IST)
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-medium">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.encounters.map((enc) => (
                  <tr
                    key={enc.encounter_id}
                    className="align-top transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                          <UserRound className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="font-semibold text-[#0F172A]">
                            {enc.patient_name}
                          </p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {enc.patient_mrn}
                          </p>
                          {isAdminPreview && (
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              Dr. {enc.doctor_name}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4 text-xs">
                      <EncounterTypeBadge type={enc.encounter_type} compact />
                      <p className="mt-1.5 text-muted-foreground">
                        {enc.ward_name && enc.bed_number
                          ? `${enc.ward_name} · Bed ${enc.bed_number}`
                          : enc.department_name}
                      </p>
                    </td>

                    <td className="max-w-xs px-5 py-4 text-xs">
                      <p className="line-clamp-1 font-medium text-[#0F172A]">
                        {enc.diagnosis?.trim() || 'Diagnosis pending'}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-muted-foreground">
                        {enc.chief_complaint?.trim() ||
                          'No chief complaint entered yet'}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-xs">
                      <p className="font-medium text-foreground">
                        {formatEncounterISTDateTime(enc.started_at)}
                      </p>
                      {enc.ended_at && (
                        <p className="mt-0.5 text-muted-foreground">
                          Done: {formatEncounterISTDateTime(enc.ended_at)}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      <EncounterStatusBadge status={enc.status} />
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <Link
                        href={`${BASE_PATH}/${enc.encounter_id}`}
                        className={
                          enc.status === 'OPEN'
                            ? 'premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs'
                            : 'premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs'
                        }
                      >
                        {enc.status === 'OPEN' ? (
                          <>
                            <PenLine className="h-3.5 w-3.5" />
                            Continue
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            View Record
                          </>
                        )}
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
