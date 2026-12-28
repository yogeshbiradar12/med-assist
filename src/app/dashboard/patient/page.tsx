import Link from 'next/link'
import { Suspense } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bed,
  Bell,
  Building2,
  CalendarDays,
  CalendarPlus,
  Clock,
  FlaskConical,
  Hourglass,
  Pill,
  ShieldCheck,
  Stethoscope,
  UserRound,
  XCircle,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { getPatientPortalOverview } from '@/lib/patient-portal/queries'
import { getPatientPortalAppointmentRequests } from '@/lib/appointments/queries'
import {
  formatPortalISTDate,
  formatPortalISTDateTime,
} from '@/lib/patient-portal/utils'
import {
  formatISTTime,
  formatISTWeekdayDate,
} from '@/lib/appointments/utils'
import { formatPrescriptionCode } from '@/lib/prescriptions/utils'
import { formatLabOrderCode } from '@/lib/laboratory/utils'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import { AppointmentStatusBadge } from '@/components/appointments/status-badge'
import { AppointmentRequestStatusBadge } from '@/components/appointments/request-status-badge'
import { AdmissionStatusBadge } from '@/components/admissions/admission-status-badge'
import { EncounterTypeBadge } from '@/components/encounters/encounter-badges'
import { PrescriptionStatusBadge } from '@/components/prescriptions/prescription-status-badge'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Patient Portal',
}

export default function PatientDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-28 rounded-xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading your health portal...
          </p>
        </div>
      }
    >
      <PatientDashboardContent />
    </Suspense>
  )
}

async function PatientDashboardContent() {
  const user = await requirePageAuth('/dashboard/patient')

  let overview: Awaited<ReturnType<typeof getPatientPortalOverview>> | null =
    null
  let appointmentRequests: Awaited<
    ReturnType<typeof getPatientPortalAppointmentRequests>
  > | null = null
  let appointmentNotifications: {
    id: string
    title: string
    body: string
    type: string
    created_at: string
  }[] = []
  let errorMessage = ''

  try {
    const supabase = await createClient()
    const [portalOverview, reqs, notifRes] = await Promise.all([
      getPatientPortalOverview(),
      getPatientPortalAppointmentRequests().catch(() => null),
      supabase
        .from('notifications')
        .select('id, title, body, type, created_at')
        .eq('user_id', user.id)
        .eq('is_read', false)
        .in('reference_type', ['appointment', 'appointment_request'])
        .order('created_at', { ascending: false })
        .limit(3),
    ])
    overview = portalOverview
    appointmentRequests = reqs
    appointmentNotifications = notifRes.data ?? []
  } catch {
    errorMessage =
      'We could not retrieve all of your health portal information right now. Please ensure migration 028 is applied or contact hospital support.'
  }

  const summary = overview?.summary ?? null
  const pendingRequests = appointmentRequests?.pending ?? []
  const rejectedRequests = appointmentRequests?.rejected ?? []

  return (
    <div className="space-y-6 animate-enter">
      {/* Header & Patient Identity Banner */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">
              My Health Portal
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Welcome, {summary ? summary.full_name : user.profile.full_name}.
              Access your authorized hospital appointments, records,
              prescriptions, and finalized lab reports.
            </p>
          </div>

          {summary && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs">
                <p className="text-teal-800">Medical Record Number</p>
                <p className="font-mono text-sm font-bold text-teal-900">
                  {summary.mrn}
                </p>
              </div>
              <Link
                href="/dashboard/patient/profile"
                className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                <UserRound className="h-3.5 w-3.5" />
                View Profile
              </Link>
              {user.profile.role === 'PATIENT' && (
                <Link
                  href="/dashboard/patient/appointments/new"
                  className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Book Appointment
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Database Error Notice */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="text-sm font-semibold text-red-800">
              Some health information is currently unavailable
            </p>
            <p className="mt-1 text-xs text-red-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Unlinked Account Notice */}
      {!errorMessage && !summary && (
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="your appointments, consultations, prescriptions, and finalized lab reports"
        />
      )}

      {/* Current Inpatient Admission Banner (when actively admitted) */}
      {overview?.activeAdmission && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                <Bed className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-[#0F172A]">
                    Current Inpatient Admission
                  </p>
                  <AdmissionStatusBadge status={overview.activeAdmission.status} />
                </div>
                <p className="mt-1 text-xs text-slate-700">
                  {overview.activeAdmission.ward_name} · Bed{' '}
                  <span className="font-mono font-semibold">
                    {overview.activeAdmission.bed_number}
                  </span>{' '}
                  · Attending Dr. {overview.activeAdmission.doctor_name} (
                  {overview.activeAdmission.department_name})
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Admitted{' '}
                  {formatPortalISTDateTime(
                    overview.activeAdmission.admitted_at
                  )}{' '}
                  IST
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/patient/admissions"
              className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 bg-white px-3.5 py-2 text-xs"
            >
              Admission Details
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Portal Statistics (Actual Uncapped Supabase Counts) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Upcoming Appointments"
          value={summary ? summary.upcoming_appointments_count : '—'}
          icon={CalendarDays}
          bg="bg-teal-100"
          color="text-teal-700"
          note={
            summary
              ? `${summary.total_appointments_count} total visits`
              : 'Link record to view'
          }
        />
        <StatCard
          label="Completed Consultations"
          value={summary ? summary.completed_encounters_count : '—'}
          icon={Stethoscope}
          bg="bg-sky-100"
          color="text-sky-700"
          note={
            summary
              ? summary.active_admissions_count > 0
                ? 'Currently admitted (IPD)'
                : `${summary.total_admissions_count} total admissions`
              : 'Link record to view'
          }
        />
        <StatCard
          label="Prescriptions"
          value={summary ? summary.prescriptions_count : '—'}
          icon={Pill}
          bg="bg-green-100"
          color="text-green-700"
          note={summary ? 'Authorized clinical Rx' : 'Link record to view'}
        />
        <StatCard
          label="Finalized Lab Reports"
          value={summary ? summary.finalized_lab_reports_count : '—'}
          icon={FlaskConical}
          bg="bg-blue-100"
          color="text-blue-700"
          note={summary ? 'Released & printable' : 'Link record to view'}
        />
      </div>

      {/* Unread Appointment Notifications (from existing notifications table) */}
      {summary && appointmentNotifications.length > 0 && (
        <section className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="mb-2.5 flex items-center gap-2">
            <Bell className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-teal-950">
              Recent Appointment Updates
            </h2>
          </div>
          <div className="space-y-2">
            {appointmentNotifications.map((notif) => (
              <div
                key={notif.id}
                className="rounded-lg border border-teal-200/80 bg-white px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#0F172A]">{notif.title}</p>
                  <span className="text-[11px] text-muted-foreground">
                    {formatPortalISTDateTime(notif.created_at)} IST
                  </span>
                </div>
                <p className="mt-1 text-slate-700">{notif.body}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pending & Declined Appointment Request Alerts */}
      {summary && (pendingRequests.length > 0 || rejectedRequests.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {pendingRequests.length > 0 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Hourglass className="h-4 w-4 text-amber-700" />
                  <h2 className="text-sm font-semibold text-amber-950">
                    Pending Appointment Requests ({pendingRequests.length})
                  </h2>
                </div>
                <Link
                  href="/dashboard/patient/appointments"
                  className="text-xs font-medium text-amber-900 underline"
                >
                  View all
                </Link>
              </div>
              <div className="space-y-2">
                {pendingRequests.slice(0, 2).map((req) => (
                  <div
                    key={req.request_id}
                    className="rounded-lg border border-amber-200 bg-white p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0F172A]">
                        Dr. {req.doctor_name} ({req.department_name})
                      </span>
                      <AppointmentRequestStatusBadge status={req.status} />
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {formatISTWeekdayDate(req.requested_at)} ·{' '}
                      {formatISTTime(req.requested_at)} IST
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {rejectedRequests.length > 0 && (
            <section className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <XCircle className="h-4 w-4 text-rose-700" />
                  <h2 className="text-sm font-semibold text-rose-950">
                    Declined Requests ({rejectedRequests.length})
                  </h2>
                </div>
                <Link
                  href="/dashboard/patient/appointments/new"
                  className="text-xs font-semibold text-rose-900 underline"
                >
                  Request another slot
                </Link>
              </div>
              <div className="space-y-2">
                {rejectedRequests.slice(0, 2).map((req) => (
                  <div
                    key={req.request_id}
                    className="rounded-lg border border-rose-200 bg-white p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0F172A]">
                        Dr. {req.doctor_name} ·{' '}
                        {formatISTWeekdayDate(req.requested_at)}
                      </span>
                      <AppointmentRequestStatusBadge status={req.status} />
                    </div>
                    {req.rejection_reason && (
                      <p className="mt-1 text-rose-900">
                        <strong>Reason:</strong> {req.rejection_reason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Live Overview Panels (only shown for linked patient records) */}
      {summary && overview && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Upcoming Appointments */}
          <section className="premium-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="premium-icon bg-teal-50 text-teal-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Upcoming Appointments
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Scheduled consultations (IST)
                  </p>
                </div>
              </div>
              <Link
                href="/dashboard/patient/appointments"
                className="text-xs font-medium text-brand-primary hover:underline"
              >
                View all
              </Link>
            </div>

            {overview.upcomingAppointments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-4 py-7 text-center text-xs text-muted-foreground">
                No upcoming appointments scheduled. Contact hospital reception
                to book a visit.
              </div>
            ) : (
              <div className="space-y-3">
                {overview.upcomingAppointments.map((appt) => (
                  <div
                    key={appt.appointment_id}
                    className="rounded-xl border border-border bg-white p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#0F172A]">
                        Dr. {appt.doctor_name}
                      </p>
                      <AppointmentStatusBadge status={appt.status} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 text-sky-700" />
                        {appt.department_name}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <Clock className="h-3.5 w-3.5 text-teal-700" />
                        {formatISTWeekdayDate(appt.scheduled_at)} ·{' '}
                        {formatISTTime(appt.scheduled_at)} IST
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Consultations */}
          <section className="premium-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="premium-icon bg-sky-50 text-sky-700">
                  <Stethoscope className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Recent Consultations
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Completed clinical visits
                  </p>
                </div>
              </div>
              <Link
                href="/dashboard/patient/medical-records"
                className="text-xs font-medium text-brand-primary hover:underline"
              >
                View all
              </Link>
            </div>

            {overview.recentConsultations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-4 py-7 text-center text-xs text-muted-foreground">
                Completed consultations will appear here after your doctor
                finalizes your visit record.
              </div>
            ) : (
              <div className="space-y-3">
                {overview.recentConsultations.map((enc) => (
                  <Link
                    key={enc.encounter_id}
                    href={`/dashboard/patient/medical-records/${enc.encounter_id}`}
                    className="block rounded-xl border border-border bg-white p-3.5 transition-colors hover:border-teal-300"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#0F172A]">
                        Dr. {enc.doctor_name}
                      </p>
                      <EncounterTypeBadge type={enc.encounter_type} compact />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {enc.department_name} ·{' '}
                      {formatPortalISTDate(enc.ended_at ?? enc.started_at)}
                    </p>
                    {enc.diagnosis?.trim() && (
                      <p className="mt-1.5 line-clamp-1 text-xs text-slate-700">
                        <strong className="text-[#0F172A]">Diagnosis:</strong>{' '}
                        {enc.diagnosis}
                      </p>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Recent Prescriptions */}
          <section className="premium-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="premium-icon bg-emerald-50 text-emerald-700">
                  <Pill className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Recent Prescriptions
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Issued medicines &amp; instructions
                  </p>
                </div>
              </div>
              <Link
                href="/dashboard/patient/prescriptions"
                className="text-xs font-medium text-brand-primary hover:underline"
              >
                View all
              </Link>
            </div>

            {overview.recentPrescriptions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-4 py-7 text-center text-xs text-muted-foreground">
                Prescriptions from completed consultations will appear here.
              </div>
            ) : (
              <div className="space-y-3">
                {overview.recentPrescriptions.map((rx) => (
                  <Link
                    key={rx.prescription_id}
                    href={`/dashboard/patient/prescriptions/${rx.prescription_id}`}
                    className="block rounded-xl border border-border bg-white p-3.5 transition-colors hover:border-teal-300"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F172A]">
                        {formatPrescriptionCode(rx.prescription_id)}
                      </span>
                      <PrescriptionStatusBadge status={rx.status} />
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#0F172A]">
                      Dr. {rx.doctor_name} · {rx.department_name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {rx.item_count}{' '}
                      {rx.item_count === 1 ? 'medicine' : 'medicines'} · Issued{' '}
                      {formatPortalISTDate(rx.created_at)}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Available Finalized Lab Reports */}
          <section className="premium-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="premium-icon bg-blue-50 text-blue-700">
                  <FlaskConical className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Available Lab Reports
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Finalized &amp; released diagnostic reports
                  </p>
                </div>
              </div>
              <Link
                href="/dashboard/patient/lab-reports"
                className="text-xs font-medium text-brand-primary hover:underline"
              >
                View all
              </Link>
            </div>

            {overview.recentLabReports.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-4 py-7 text-center text-xs text-muted-foreground">
                No finalized laboratory reports available yet. Pending tests are
                released only once verified by lab staff.
              </div>
            ) : (
              <div className="space-y-3">
                {overview.recentLabReports.map((report) => (
                  <Link
                    key={report.lab_order_id}
                    href={`/dashboard/patient/lab-reports/${report.lab_order_id}`}
                    className="block rounded-xl border border-border bg-white p-3.5 transition-colors hover:border-teal-300"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F172A]">
                        {formatLabOrderCode(report.lab_order_id)}
                      </span>
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Finalized
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs font-medium text-[#0F172A]">
                      {report.test_names}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Dr. {report.doctor_name} · Ordered{' '}
                      {formatPortalISTDate(report.ordered_at)}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Recent Authorized Medical Activity Timeline */}
      {summary && overview && overview.recentActivity.length > 0 && (
        <section className="premium-card p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="premium-icon bg-slate-100 text-slate-700">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Recent Authorized Medical Activity
              </h2>
              <p className="text-xs text-muted-foreground">
                Chronological summary of your linked hospital care events (IST)
              </p>
            </div>
          </div>

          <div className="divide-y divide-border">
            {overview.recentActivity.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="flex flex-col gap-1 py-3 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between sm:px-2 sm:rounded-lg"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#0F172A]">
                    {item.title}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {item.subtitle}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 text-xs">
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    {item.statusLabel}
                  </span>
                  <span className="whitespace-nowrap text-muted-foreground">
                    {formatPortalISTDateTime(item.timestamp)} IST
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Quick Navigation Modules */}
      <div>
        <h2 className="mb-3 text-sm font-semibold text-[#0F172A]">
          Your Health Modules
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="premium-card flex min-h-[190px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
                <UserRound className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Medical Profile
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View your MRN, blood group, emergency contact, and recorded
                allergies.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/patient/profile"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Profile
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[190px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <CalendarDays className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                My Appointments
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View upcoming and previous consultations with assigned doctors.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link
                href="/dashboard/patient/appointments"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Appointments
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              {summary && user.profile.role === 'PATIENT' && (
                <Link
                  href="/dashboard/patient/appointments/new"
                  className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Book
                </Link>
              )}
            </div>
          </div>

          <div className="premium-card flex min-h-[190px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-700">
                <Bed className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                My Admissions
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View your inpatient ward allocation, admission history, and
                discharge summaries.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/patient/admissions"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Admissions
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[190px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
                <Stethoscope className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Medical Records
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Review completed OPD and IPD consultations, diagnoses, and
                treatment plans.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/patient/medical-records"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Records
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[190px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <Pill className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                My Prescriptions
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View and print prescribed medicines, dosage instructions, and
                pharmacy status.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/patient/prescriptions"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Prescriptions
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[190px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                <FlaskConical className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Laboratory Reports
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Access and print finalized diagnostic test reports verified by
                laboratory staff.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/patient/lab-reports"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Lab Reports
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <ComingSoonCard
            title="My Invoices"
            description="Review hospital billing statements and payment history (managed by billing module)."
          />

          <ComingSoonCard
            title="Notifications"
            description="Receive appointment reminders and hospital health alerts."
          />
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <div>
          <p className="text-sm font-semibold text-[#0F766E]">
            Patient privacy &amp; data protection
          </p>
          <p className="mt-0.5 text-xs text-[#0F766E]/80">
            MED ASSIST enforces authenticated ownership and database-level row
            security so you only ever see medical records linked to your own
            verified patient account.
          </p>
        </div>
      </div>
    </div>
  )
}
