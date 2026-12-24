import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Heart,
  UserRound,
  Search,
  Filter,
  Bed,
  CalendarDays,
  Stethoscope,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  History,
  ArrowRight,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getDoctorAssignedPatients } from '@/lib/encounters/queries'
import {
  calculatePatientAgeYears,
  formatEncounterISTDateTime,
} from '@/lib/encounters/utils'
import { AppointmentStatusBadge } from '@/components/appointments/status-badge'
import { StartConsultationButton } from '@/components/encounters/start-consultation-button'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Assigned Patients',
}

const BASE_PATH = '/dashboard/doctor/patients'

type PageProps = {
  searchParams: Promise<{
    q?: string
    care?: string
  }>
}

export default function DoctorAssignedPatientsPage({
  searchParams,
}: PageProps) {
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
            Loading assigned patients...
          </p>
        </div>
      }
    >
      <DoctorAssignedPatientsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function DoctorAssignedPatientsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const isAdminPreview = user.profile.role === 'ADMIN'

  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const careType = typeof params.care === 'string' ? params.care.trim() : 'all'

  let data: Awaited<ReturnType<typeof getDoctorAssignedPatients>> | null = null
  let errorMessage = ''

  try {
    data = await getDoctorAssignedPatients({ search, careType })
  } catch {
    errorMessage =
      'Unable to load assigned patients right now. Ensure migration 024 is applied and refresh.'
  }

  const hasFilters = Boolean(
    data?.filters.search ||
      (data?.filters.careType && data.filters.careType !== 'all')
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
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-rose-50 text-rose-700">
              <Heart className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                My Assigned Patients
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Dr. {user.profile.full_name} · Patients assigned via OPD
                appointments, IPD admissions, or clinical encounters.
              </p>
            </div>
          </div>

          <Link
            href="/dashboard/doctor/encounters"
            className="premium-button-outline inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs"
          >
            <Stethoscope className="h-4 w-4" />
            All Encounters
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Least-Privilege Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="text-sm font-semibold text-teal-900">
            {isAdminPreview
              ? 'Administrator clinical directory preview'
              : 'Assigned-patient privacy boundary active'}
          </p>
          <p className="mt-0.5 text-xs text-teal-800">
            {isAdminPreview
              ? 'Viewing patients linked to clinical appointments, admissions, or encounters.'
              : 'You can access only patients explicitly assigned to you through verified appointments, admissions, or consultations. Unrelated hospital records remain restricted.'}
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
                Assigned Patients
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? data.totalAssignedCount : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <Bed className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Active IPD Admissions
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? data.activeAdmissionsCount : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-amber-50 text-amber-700">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Open Consultations
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? data.openEncountersCount : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filters + Directory */}
      <div className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-7">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  aria-label="Search assigned patients"
                  defaultValue={data?.filters.search ?? search}
                  maxLength={100}
                  placeholder="Search by patient name, MRN, ward, or bed..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-5">
                <select
                  name="care"
                  aria-label="Filter by care context"
                  defaultValue={data?.filters.careType ?? 'all'}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="all">All Assigned Patients</option>
                  <option value="open_encounter">With Open Consultation</option>
                  <option value="ipd">Currently Admitted (IPD)</option>
                  <option value="opd">With OPD Appointments</option>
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
                  Showing {data.patients.length} of {data.totalAssignedCount}{' '}
                  assigned patients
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
        {data && data.patients.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Heart className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              No assigned patients found
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'Try clearing or adjusting your search term or care filter.'
                : 'Patients assigned to you through appointments or admissions will appear here automatically.'}
            </p>
          </div>
        )}

        {/* Assigned Patient List */}
        {data && data.patients.length > 0 && (
          <div className="divide-y">
            {data.patients.map((pt) => {
              const eligibleOpd =
                pt.latest_appointment_id &&
                pt.latest_appointment_at &&
                (pt.latest_appointment_status === 'SCHEDULED' ||
                  pt.latest_appointment_status === 'CONFIRMED' ||
                  pt.latest_appointment_status === 'IN_PROGRESS')

              return (
                <div
                  key={pt.patient_id}
                  className="flex flex-col gap-4 p-5 transition-colors hover:bg-slate-50/60 lg:flex-row lg:items-start lg:justify-between"
                >
                  <div className="flex items-start gap-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                      <UserRound className="h-5 w-5" />
                    </div>

                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-[#0F172A]">
                          {pt.patient_name}
                        </h3>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                          {pt.patient_mrn}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {calculatePatientAgeYears(pt.date_of_birth)} yrs ·{' '}
                          <span className="capitalize">
                            {pt.gender.toLowerCase()}
                          </span>
                        </span>
                        {pt.blood_group && (
                          <span className="rounded bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                            {pt.blood_group}
                          </span>
                        )}
                      </div>

                      {pt.allergies?.trim() && (
                        <p className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                          Allergies: {pt.allergies}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                        {pt.active_admission_id && (
                          <span className="inline-flex items-center gap-1 font-medium text-sky-900">
                            <Bed className="h-3.5 w-3.5 text-sky-700" />
                            IPD: {pt.active_ward_name} · Bed{' '}
                            <span className="font-mono font-bold">
                              {pt.active_bed_number}
                            </span>
                          </span>
                        )}

                        {pt.latest_appointment_at &&
                          pt.latest_appointment_status && (
                            <span className="inline-flex items-center gap-1.5">
                              <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                              OPD ({pt.total_appointments}):{' '}
                              {formatEncounterISTDateTime(
                                pt.latest_appointment_at
                              )}
                              <AppointmentStatusBadge
                                status={pt.latest_appointment_status}
                              />
                            </span>
                          )}

                        <span className="inline-flex items-center gap-1">
                          <History className="h-3.5 w-3.5 text-slate-500" />
                          {pt.total_encounters} encounter(s)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Consultation Actions */}
                  <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-15 lg:shrink-0 lg:justify-end lg:pl-0">
                    {pt.open_encounter_id ? (
                      <Link
                        href={`/dashboard/doctor/encounters/${pt.open_encounter_id}`}
                        className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                      >
                        <Stethoscope className="h-3.5 w-3.5" />
                        Continue Consultation
                      </Link>
                    ) : pt.active_admission_id ? (
                      <StartConsultationButton
                        mode="ipd"
                        admissionId={pt.active_admission_id}
                        label="Start IPD Consultation"
                      />
                    ) : eligibleOpd &&
                      pt.latest_appointment_id &&
                      pt.latest_appointment_at ? (
                      <StartConsultationButton
                        mode="opd"
                        appointmentId={pt.latest_appointment_id}
                        scheduledAt={pt.latest_appointment_at}
                        serverNowIso={data.serverNowIso}
                        label={
                          pt.latest_appointment_status === 'IN_PROGRESS'
                            ? 'Open OPD Consultation'
                            : 'Start OPD Consultation'
                        }
                      />
                    ) : null}

                    {pt.total_encounters > 0 && (
                      <Link
                        href={`/dashboard/doctor/encounters?patientId=${pt.patient_id}`}
                        className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                      >
                        <History className="h-3.5 w-3.5" />
                        History ({pt.total_encounters})
                      </Link>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
