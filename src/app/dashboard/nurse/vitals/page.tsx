import Link from 'next/link'
import { Suspense } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bed,
  ClipboardList,
  Clock,
  Filter,
  Heart,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getNurseAssignedPatients,
  getPatientVitals,
} from '@/lib/nursing/queries'
import {
  formatBloodPressure,
  formatNumberFixed,
  formatNursingISTDateTime,
  getCurrentISTDateTimeLocal,
} from '@/lib/nursing/utils'
import { RecordVitalsForm } from '@/components/nursing/record-vitals-form'
import { EncounterStatusBadge } from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Patient Vital Signs',
}

const BASE_PATH = '/dashboard/nurse/vitals'

type PageProps = {
  searchParams: Promise<{
    q?: string
    patient?: string
    encounter?: string
  }>
}

export default function NurseVitalsPage({ searchParams }: PageProps) {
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
          <div className="h-80 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading patient vital signs workspace...
          </p>
        </div>
      }
    >
      <NurseVitalsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function NurseVitalsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const patientId =
    typeof params.patient === 'string' ? params.patient.trim() : ''
  const encounterId =
    typeof params.encounter === 'string' ? params.encounter.trim() : ''

  let assignedData: Awaited<ReturnType<typeof getNurseAssignedPatients>> | null =
    null
  let vitalsHistory: Awaited<ReturnType<typeof getPatientVitals>> = []
  let errorMessage = ''

  try {
    const [assignedRes, vitalsRes] = await Promise.all([
      getNurseAssignedPatients(),
      getPatientVitals({
        patientId: patientId || undefined,
        search: search || undefined,
      }),
    ])
    assignedData = assignedRes
    vitalsHistory = vitalsRes
  } catch {
    errorMessage =
      'Unable to load patient vitals right now. Ensure migration 025 is applied and refresh.'
  }

  const allPatients = assignedData?.allPatients ?? []
  const stats = assignedData?.stats
  const hasFilters = Boolean(search || patientId)
  const defaultRecordedAtLocal = getCurrentISTDateTimeLocal()

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/nurse"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to nursing overview
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/nurse/patients"
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Heart className="h-3.5 w-3.5" />
            Assigned Patients
          </Link>
          <Link
            href="/dashboard/nurse/notes"
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Nursing Notes
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Page Header */}
      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-sky-50 text-sky-700">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Patient Vital Signs
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {user.profile.full_name} · Record and monitor vital sign
              observations for active inpatients in your department.
            </p>
          </div>
        </div>
      </div>

      {/* Scope Banner */}
      {stats && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <div>
            <p className="text-sm font-semibold text-teal-900">
              {stats.isAdminScope
                ? 'Administrator nursing vitals overview'
                : stats.assignedDepartmentName
                  ? `Scoped to assigned department: ${stats.assignedDepartmentName}`
                  : 'No active department assigned to your staff profile'}
            </p>
            <p className="mt-0.5 text-xs text-teal-800">
              {stats.isAdminScope
                ? 'Viewing and recording vitals for active inpatients across all hospital departments.'
                : stats.assignedDepartmentName
                  ? `You can record and view vital signs for currently admitted patients in ${stats.assignedDepartmentName} with an open IPD clinical encounter.`
                  : 'Ask an administrator to assign an active department to your staff profile before recording vitals.'}
            </p>
          </div>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Active Inpatients
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#0F172A]">
            {stats ? stats.activeInpatients : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Open Encounters Ready
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
            {stats ? stats.openIpdEncounters : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Vitals Recorded Today
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
            {stats ? stats.vitalsToday : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Patients Checked Today
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-teal-700">
            {stats ? stats.patientsWithVitalsToday : '—'}
          </p>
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

      {/* Record Vital Signs Form */}
      {assignedData && (
        <RecordVitalsForm
          patients={allPatients}
          defaultPatientId={patientId}
          defaultEncounterId={encounterId}
          defaultRecordedAtLocal={defaultRecordedAtLocal}
        />
      )}

      {/* Vital Signs History */}
      <section className="premium-card overflow-hidden">
        <div className="border-b p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Vital Signs History ({vitalsHistory.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Chronological vital sign entries within your authorized nursing
                scope.
              </p>
            </div>
          </div>

          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-7">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  defaultValue={search}
                  maxLength={100}
                  placeholder="Search patient name, MRN, ward, bed, nurse, or notes..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-5">
                <select
                  name="patient"
                  defaultValue={patientId}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Assigned Patients</option>
                  {allPatients.map((pt) => (
                    <option key={pt.patient_id} value={pt.patient_id}>
                      {pt.patient_name} ({pt.patient_mrn}) · {pt.ward_name} Bed{' '}
                      {pt.bed_number}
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

        {vitalsHistory.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <div className="premium-icon mb-3 bg-slate-100 text-slate-500">
              <Activity className="h-6 w-6" />
            </div>
            <h3 className="font-semibold text-[#0F172A]">
              No vital sign records found
            </h3>
            <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
              {hasFilters
                ? 'No vital sign records match your current search or patient filter.'
                : 'Recorded vitals for active inpatients in your department will appear here.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Patient &amp; Bed
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Recorded (IST)
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Temp
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    BP
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    HR
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    RR
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    SpO₂
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Wt / Ht
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Recorded By
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {vitalsHistory.map((v) => {
                  const temp = formatNumberFixed(v.temperature_celsius, 1)
                  const bp = formatBloodPressure(
                    v.blood_pressure_systolic,
                    v.blood_pressure_diastolic
                  )
                  const spo2 = formatNumberFixed(v.oxygen_saturation, 1)
                  const wt = formatNumberFixed(v.weight_kg, 1)
                  const ht = formatNumberFixed(v.height_cm, 1)

                  return (
                    <tr
                      key={v.vital_id}
                      className="align-top transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#0F172A]">
                          {v.patient_name}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {v.patient_mrn}
                        </p>
                        {v.ward_name && v.bed_number && (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-teal-800">
                            <Bed className="h-3 w-3" />
                            {v.ward_name} · Bed {v.bed_number}
                          </p>
                        )}
                        {v.notes?.trim() && (
                          <p className="mt-1 max-w-xs text-[11px] text-slate-600">
                            Note: {v.notes}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        <p className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {formatNursingISTDateTime(v.recorded_at)}
                        </p>
                        <div className="mt-1">
                          <EncounterStatusBadge status={v.encounter_status} />
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 font-medium tabular-nums">
                        {temp !== null ? `${temp} °C` : '—'}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 font-medium tabular-nums">
                        {bp ?? '—'}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 font-medium tabular-nums">
                        {v.heart_rate_bpm !== null
                          ? `${v.heart_rate_bpm} bpm`
                          : '—'}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 font-medium tabular-nums">
                        {v.respiratory_rate !== null
                          ? `${v.respiratory_rate} /min`
                          : '—'}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 font-medium tabular-nums">
                        {spo2 !== null ? `${spo2}%` : '—'}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-muted-foreground">
                        {wt !== null || ht !== null
                          ? `${wt !== null ? `${wt} kg` : '—'} / ${ht !== null ? `${ht} cm` : '—'}`
                          : '—'}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                          <UserRound className="h-3 w-3 text-slate-400" />
                          {v.recorded_by_name}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
