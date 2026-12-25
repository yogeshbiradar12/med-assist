import Link from 'next/link'
import { Suspense } from 'react'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bed,
  Building2,
  ClipboardList,
  Clock,
  Filter,
  Heart,
  Info,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getNurseAssignedPatients } from '@/lib/nursing/queries'
import {
  formatAdmissionISTDateTime,
  formatStayDuration,
} from '@/lib/admissions/utils'
import { formatNursingISTDateTime } from '@/lib/nursing/utils'
import { AdmissionStatusBadge } from '@/components/admissions/admission-status-badge'
import { VitalsSnapshot } from '@/components/nursing/vitals-snapshot'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Assigned Admitted Patients',
}

const BASE_PATH = '/dashboard/nurse/patients'

type PageProps = {
  searchParams: Promise<{
    q?: string
    ward?: string
    encounter?: string
  }>
}

export default function NursePatientsPage({ searchParams }: PageProps) {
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
  const encounterState =
    typeof params.encounter === 'string' ? params.encounter.trim() : 'all'

  let data: Awaited<ReturnType<typeof getNurseAssignedPatients>> | null = null
  let errorMessage = ''

  try {
    data = await getNurseAssignedPatients({
      search,
      wardId,
      encounterState,
    })
  } catch {
    errorMessage =
      'Unable to load assigned admitted patients right now. Ensure migration 025 is applied and refresh.'
  }

  const patients = data?.patients ?? []
  const wardOptions = data?.wardOptions ?? []
  const stats = data?.stats
  const hasFilters = Boolean(
    search || wardId || (encounterState && encounterState !== 'all')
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
            <div className="premium-icon bg-rose-50 text-rose-700">
              <Heart className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Assigned Admitted Patients
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {user.profile.full_name} · Currently admitted inpatients in your
                authorized department with latest vitals and nursing notes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/nurse/vitals"
              className="premium-button-outline inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Activity className="h-3.5 w-3.5" />
              Vitals Log
            </Link>
            <Link
              href="/dashboard/nurse/notes"
              className="premium-button-outline inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Notes Log
            </Link>
            <Link
              href="/dashboard/nurse/wards"
              className="premium-button-outline inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Bed className="h-3.5 w-3.5" />
              Ward Board
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Least-Privilege Scope Notice */}
      {stats && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <div>
            <p className="text-sm font-semibold text-teal-900">
              {stats.isAdminScope
                ? 'Administrator inpatient overview'
                : stats.assignedDepartmentName
                  ? `Scoped to assigned department: ${stats.assignedDepartmentName}`
                  : 'No department assigned to your staff profile'}
            </p>
            <p className="mt-0.5 text-xs text-teal-800">
              {stats.isAdminScope
                ? 'Viewing currently admitted patients across all departments.'
                : stats.assignedDepartmentName
                  ? `Showing only currently admitted patients in ${stats.assignedDepartmentName}. Recording vitals or nursing notes requires an OPEN inpatient encounter started by the attending doctor.`
                  : 'An administrator must assign an active department to your staff profile before admitted patients in your ward appear here.'}
            </p>
          </div>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                {stats ? stats.activeInpatients : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-emerald-50 text-emerald-700">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Open IPD Encounters
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-emerald-700">
                {stats ? stats.openIpdEncounters : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Vitals Today
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-sky-700">
                {stats ? stats.vitalsToday : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Assigned Department
              </p>
              <p className="mt-0.5 truncate text-base font-bold text-[#0F172A]">
                {stats
                  ? stats.isAdminScope
                    ? 'All Departments'
                    : stats.assignedDepartmentName || 'Unassigned'
                  : '—'}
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
              <div className="relative sm:col-span-5">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  defaultValue={search}
                  maxLength={100}
                  placeholder="Search patient name, MRN, bed, or doctor..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-4">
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

              <div className="sm:col-span-3">
                <select
                  name="encounter"
                  defaultValue={encounterState}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="all">All Encounter States</option>
                  <option value="open">Open Encounter Ready</option>
                  <option value="awaiting_encounter">
                    Awaiting Doctor Consultation
                  </option>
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
        {data && patients.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Heart className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              No active admitted patients found
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {stats && !stats.isAdminScope && !stats.assignedDepartmentId
                ? 'Your staff profile does not have an active department assigned yet.'
                : hasFilters
                  ? 'No admitted patients match your current search or filters.'
                  : 'There are currently no admitted patients in your assigned department.'}
            </p>
          </div>
        )}

        {/* Assigned Inpatient Care Cards */}
        {data && patients.length > 0 && (
          <div className="divide-y">
            {patients.map((pt) => {
              const hasOpenEncounter = Boolean(pt.open_encounter_id)
              const vitalsHref = pt.open_encounter_id
                ? `/dashboard/nurse/vitals?patient=${pt.patient_id}&encounter=${pt.open_encounter_id}`
                : `/dashboard/nurse/vitals?patient=${pt.patient_id}`
              const notesHref = pt.open_encounter_id
                ? `/dashboard/nurse/notes?patient=${pt.patient_id}&encounter=${pt.open_encounter_id}`
                : `/dashboard/nurse/notes?patient=${pt.patient_id}`

              return (
                <div key={pt.admission_id} className="p-5 space-y-4">
                  {/* Top Row: Patient Identity + Ward/Bed + Actions */}
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                        <UserRound className="h-5 w-5" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[#0F172A]">
                            {pt.patient_name}
                          </h3>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                            {pt.patient_mrn}
                          </span>
                          <AdmissionStatusBadge status={pt.admission_status} />
                          {hasOpenEncounter ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                              Open Encounter
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                              Awaiting Doctor Consultation
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="capitalize">
                            {pt.patient_gender.toLowerCase()}
                          </span>
                          {pt.patient_blood_group && (
                            <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                              {pt.patient_blood_group}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 font-medium text-teal-800">
                            <Bed className="h-3.5 w-3.5" />
                            {pt.ward_name} · Bed {pt.bed_number}
                            {pt.ward_floor ? ` (${pt.ward_floor})` : ''}
                          </span>
                          <span className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                            <Stethoscope className="h-3.5 w-3.5 text-sky-700" />
                            Dr. {pt.doctor_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Admitted {formatAdmissionISTDateTime(pt.admitted_at)}{' '}
                            ({formatStayDuration(
                              pt.admitted_at,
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
                          {pt.admission_reason}
                        </p>

                        {pt.patient_allergies?.trim() && (
                          <p className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                            Allergies: {pt.patient_allergies}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Quick Nursing Actions */}
                    <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                      {hasOpenEncounter ? (
                        <>
                          <Link
                            href={vitalsHref}
                            className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                          >
                            <Activity className="h-3.5 w-3.5" />
                            Record Vitals
                          </Link>
                          <Link
                            href={notesHref}
                            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                          >
                            <ClipboardList className="h-3.5 w-3.5" />
                            Add Nursing Note
                          </Link>
                        </>
                      ) : (
                        <>
                          <Link
                            href={vitalsHref}
                            className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                          >
                            <Activity className="h-3.5 w-3.5" />
                            Vitals History ({pt.total_vitals_count})
                          </Link>
                          <Link
                            href={notesHref}
                            className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                          >
                            <ClipboardList className="h-3.5 w-3.5" />
                            Notes ({pt.total_notes_count})
                          </Link>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Open Encounter Prerequisite Notice (when doctor hasn't opened IPD encounter yet) */}
                  {!hasOpenEncounter && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <span>
                        No active <strong>OPEN</strong> clinical encounter on
                        this admission. Ask Dr. {pt.doctor_name} to start an IPD
                        consultation before recording new vitals or nursing
                        notes.
                      </span>
                    </div>
                  )}

                  {/* Latest Vitals & Latest Nursing Note Grid */}
                  <div className="grid gap-3 lg:grid-cols-2">
                    <div className="rounded-xl border border-border bg-slate-50/70 p-3.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Most Recent Vitals ({pt.total_vitals_count})
                        </p>
                        <Link
                          href={vitalsHref}
                          className="text-[11px] font-medium text-brand-primary hover:underline"
                        >
                          View all
                        </Link>
                      </div>
                      <VitalsSnapshot
                        temperatureCelsius={pt.latest_temperature_celsius}
                        bpSystolic={pt.latest_bp_systolic}
                        bpDiastolic={pt.latest_bp_diastolic}
                        heartRateBpm={pt.latest_heart_rate_bpm}
                        respiratoryRate={pt.latest_respiratory_rate}
                        oxygenSaturation={pt.latest_oxygen_saturation}
                        weightKg={pt.latest_weight_kg}
                        heightCm={pt.latest_height_cm}
                        recordedAt={pt.latest_vital_recorded_at}
                        compact
                      />
                    </div>

                    <div className="rounded-xl border border-border bg-slate-50/70 p-3.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Latest Nursing Note ({pt.total_notes_count})
                        </p>
                        <Link
                          href={notesHref}
                          className="text-[11px] font-medium text-brand-primary hover:underline"
                        >
                          View all
                        </Link>
                      </div>

                      {pt.latest_note_text ? (
                        <div className="space-y-1.5">
                          <p className="line-clamp-2 text-xs text-slate-800">
                            {pt.latest_note_text}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {pt.latest_note_author}
                            {pt.latest_note_at
                              ? ` · ${formatNursingISTDateTime(pt.latest_note_at)} IST`
                              : ''}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs italic text-muted-foreground">
                          No nursing notes documented yet.
                        </p>
                      )}
                    </div>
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
