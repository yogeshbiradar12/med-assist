import Link from 'next/link'
import {
  Activity,
  ArrowRight,
  Bed,
  ClipboardList,
  Clock,
  Heart,
  ShieldCheck,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getWardAndBedDashboardStats } from '@/lib/wards/queries'
import {
  getNursingDashboardStats,
  getNursingNotes,
  getPatientVitals,
} from '@/lib/nursing/queries'
import {
  formatBloodPressure,
  formatNumberFixed,
  formatNursingISTDateTime,
} from '@/lib/nursing/utils'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nurse Dashboard' }

export default async function NurseDashboardPage() {
  const user = await requirePageAuth('/dashboard/nurse')

  const [wardStats, nursingStats, recentVitals, recentNotes] =
    await Promise.all([
      getWardAndBedDashboardStats(),
      getNursingDashboardStats().catch(() => null),
      getPatientVitals().then((rows) => rows.slice(0, 5)).catch(() => []),
      getNursingNotes().then((rows) => rows.slice(0, 5)).catch(() => []),
    ])

  const assignedInpatients =
    nursingStats?.activeInpatients ?? wardStats.activeAdmissions

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Nursing Overview</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Welcome, {user.profile.full_name}. Here&apos;s your live inpatient
          care and ward status.
        </p>
      </div>

      {/* Department Scope Notice */}
      {nursingStats && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <div>
            <p className="text-sm font-semibold text-teal-900">
              {nursingStats.isAdminScope
                ? 'Administrator Nursing Overview — All Active Departments'
                : nursingStats.assignedDepartmentName
                  ? `Assigned Nursing Department: ${nursingStats.assignedDepartmentName}`
                  : 'No active department assigned to your staff profile'}
            </p>
            <p className="mt-0.5 text-xs text-teal-800">
              {nursingStats.isAdminScope
                ? `Monitoring ${nursingStats.activeInpatients} admitted patients and ${nursingStats.openIpdEncounters} open IPD encounters.`
                : nursingStats.assignedDepartmentName
                  ? `Inpatient counts, vitals, and nursing notes below reflect currently admitted patients in ${nursingStats.assignedDepartmentName}.`
                  : 'An administrator must assign an active department to your staff profile before department inpatients appear.'}
            </p>
          </div>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Assigned Inpatients"
          value={assignedInpatients}
          icon={Heart}
          bg="bg-rose-100"
          color="text-rose-700"
          note={
            nursingStats
              ? `${nursingStats.openIpdEncounters} open IPD encounters`
              : `Across ${wardStats.activeWards} active wards`
          }
        />
        <StatCard
          label="Available Beds"
          value={wardStats.availableBeds}
          icon={Bed}
          bg="bg-green-100"
          color="text-green-700"
          note={`${wardStats.occupiedBeds}/${wardStats.totalBeds} occupied (${wardStats.occupancyPercentage}%)`}
        />
        <StatCard
          label="Vitals Today"
          value={nursingStats ? nursingStats.vitalsToday : '—'}
          icon={Activity}
          bg="bg-sky-100"
          color="text-sky-700"
          note={
            nursingStats
              ? `${nursingStats.patientsWithVitalsToday} patients monitored today`
              : 'Apply migration 025'
          }
        />
        <StatCard
          label="Nursing Notes Today"
          value={nursingStats ? nursingStats.notesToday : '—'}
          icon={ClipboardList}
          bg="bg-teal-100"
          color="text-teal-700"
          note={
            nursingStats
              ? `Ward capacity: ${wardStats.reservedBeds} reserved · ${wardStats.maintenanceBeds} maint.`
              : 'Apply migration 025'
          }
        />
      </div>

      {/* Recent Nursing Activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recent Vital Signs */}
        <section className="premium-card overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <Activity className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Recent Vital Signs
                </h2>
                <p className="text-xs text-muted-foreground">
                  Latest measurements in your department scope
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/nurse/vitals"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-primary hover:underline"
            >
              Open Vitals
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentVitals.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted-foreground">
              No recent vital sign observations recorded yet.
            </div>
          ) : (
            <div className="divide-y">
              {recentVitals.map((v) => {
                const temp = formatNumberFixed(v.temperature_celsius, 1)
                const bp = formatBloodPressure(
                  v.blood_pressure_systolic,
                  v.blood_pressure_diastolic
                )
                const spo2 = formatNumberFixed(v.oxygen_saturation, 1)

                return (
                  <div key={v.vital_id} className="px-5 py-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0F172A]">
                        {v.patient_name}{' '}
                        <span className="font-mono font-normal text-muted-foreground">
                          ({v.patient_mrn})
                        </span>
                      </p>
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {formatNursingISTDateTime(v.recorded_at)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px] tabular-nums text-slate-700">
                      {temp !== null && <span>Temp: {temp} °C</span>}
                      {bp !== null && <span>BP: {bp}</span>}
                      {v.heart_rate_bpm !== null && (
                        <span>HR: {v.heart_rate_bpm} bpm</span>
                      )}
                      {spo2 !== null && <span>SpO₂: {spo2}%</span>}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {v.ward_name && v.bed_number
                        ? `${v.ward_name} · Bed ${v.bed_number} · `
                        : ''}
                      By {v.recorded_by_name}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* Recent Nursing Notes */}
        <section className="premium-card overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <ClipboardList className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Recent Nursing Notes
                </h2>
                <p className="text-xs text-muted-foreground">
                  Latest care observations and handover updates
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/nurse/notes"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-primary hover:underline"
            >
              Open Notes
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentNotes.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted-foreground">
              No recent nursing notes documented yet.
            </div>
          ) : (
            <div className="divide-y">
              {recentNotes.map((n) => (
                <div key={n.note_id} className="px-5 py-3.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0F172A]">
                      {n.patient_name}{' '}
                      <span className="font-mono font-normal text-muted-foreground">
                        ({n.patient_mrn})
                      </span>
                    </p>
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {formatNursingISTDateTime(n.noted_at)}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs text-slate-700">{n.note}</p>
                  <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <UserRound className="h-3 w-3" />
                    {n.nurse_name}
                    {n.ward_name && n.bed_number
                      ? ` · ${n.ward_name} Bed ${n.bed_number}`
                      : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Nursing Modules */}
      <div>
        <h2 className="mb-3 text-sm font-semibold text-[#0F172A]">
          Nursing Modules
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
                <Heart className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Assigned Patients
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View admitted patients in your department with bed details,
                latest vitals, and care notes.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/nurse/patients"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Admitted Patients
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-700">
                <Activity className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Vitals Recording
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Record temperature, blood pressure, pulse, SpO₂, respiration,
                weight, and height with full history.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/nurse/vitals"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Record Vitals
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <ClipboardList className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Nursing Notes
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Document patient care observations, comfort checks, and shift
                handover updates.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/nurse/notes"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Nursing Notes
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-700">
                <Bed className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Ward &amp; Bed Map
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Monitor ward occupancy and update operational bed readiness
                across assigned wards.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/nurse/wards"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Ward Board
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <ComingSoonCard
            title="Care Tasks"
            description="Manage and check off patient care tasks by shift."
          />
        </div>
      </div>
    </div>
  )
}
