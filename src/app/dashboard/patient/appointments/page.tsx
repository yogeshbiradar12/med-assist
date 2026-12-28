import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Clock,
  Stethoscope,
  Building2,
  ShieldCheck,
  AlertCircle,
  History,
  FileText,
  Hourglass,
  XCircle,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getPatientPortalAppointmentRequests,
  getPatientPortalAppointments,
} from '@/lib/appointments/queries'
import {
  formatISTDateTime,
  formatISTWeekdayDate,
  formatISTTime,
} from '@/lib/appointments/utils'
import { AppointmentStatusBadge } from '@/components/appointments/status-badge'
import { AppointmentRequestStatusBadge } from '@/components/appointments/request-status-badge'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import type {
  AppointmentRequestSummary,
  AppointmentSummary,
} from '@/types/database'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Appointments',
}

export default function PatientAppointmentsPage() {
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
          <div className="h-56 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading your appointments...
          </p>
        </div>
      }
    >
      <PatientAppointmentsContent />
    </Suspense>
  )
}

function PatientAppointmentCard({ appt }: { appt: AppointmentSummary }) {
  return (
    <div className="rounded-xl border border-border bg-white p-5 transition-colors hover:border-teal-200">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
              <Stethoscope className="h-4 w-4 text-teal-700" />
              Dr. {appt.doctor_name}
            </span>
            <AppointmentStatusBadge status={appt.status} />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Building2 className="h-3.5 w-3.5 text-sky-700" />
              {appt.department_name}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
              {formatISTWeekdayDate(appt.scheduled_at)}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Clock className="h-3.5 w-3.5 text-teal-700" />
              {formatISTTime(appt.scheduled_at)} IST ({appt.duration_minutes}{' '}
              min)
            </span>
          </div>

          {appt.reason?.trim() && (
            <p className="inline-flex items-start gap-1.5 text-xs text-muted-foreground">
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>{appt.reason}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

function PatientRequestCard({ req }: { req: AppointmentRequestSummary }) {
  const isRejected = req.status === 'REJECTED'

  return (
    <div
      className={`rounded-xl border p-5 ${
        isRejected
          ? 'border-rose-200 bg-rose-50/40'
          : 'border-amber-200 bg-amber-50/40'
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
              <Stethoscope className="h-4 w-4 text-teal-700" />
              Dr. {req.doctor_name}
            </span>
            <AppointmentRequestStatusBadge status={req.status} />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Building2 className="h-3.5 w-3.5 text-sky-700" />
              {req.department_name}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
              {formatISTWeekdayDate(req.requested_at)}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Clock className="h-3.5 w-3.5 text-teal-700" />
              {formatISTTime(req.requested_at)} IST ({req.duration_minutes} min)
            </span>
          </div>

          {req.reason?.trim() && (
            <p className="inline-flex items-start gap-1.5 text-xs text-muted-foreground">
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>{req.reason}</span>
            </p>
          )}

          <p className="text-[11px] text-muted-foreground">
            Submitted {formatISTDateTime(req.created_at)} IST
            {req.reviewed_at
              ? ` · Reviewed ${formatISTDateTime(req.reviewed_at)} IST`
              : ' · Awaiting reception verification (not a guaranteed reservation yet)'}
          </p>

          {isRejected && req.rejection_reason && (
            <div className="mt-2 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs text-rose-900">
              <strong className="font-semibold">Reception note:</strong>{' '}
              {req.rejection_reason}
            </div>
          )}
        </div>

        {isRejected && (
          <Link
            href="/dashboard/patient/appointments/new"
            className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 bg-white px-3.5 py-2 text-xs"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Request Another Slot
          </Link>
        )}
      </div>
    </div>
  )
}

async function PatientAppointmentsContent() {
  const user = await requirePageAuth('/dashboard/patient/appointments')

  let data: Awaited<ReturnType<typeof getPatientPortalAppointments>> | null =
    null
  let requestsData: Awaited<
    ReturnType<typeof getPatientPortalAppointmentRequests>
  > | null = null
  let errorMessage = ''

  try {
    const [appts, reqs] = await Promise.all([
      getPatientPortalAppointments(),
      getPatientPortalAppointmentRequests().catch(() => null),
    ])
    data = appts
    requestsData = reqs
  } catch {
    errorMessage =
      'We could not retrieve your appointments right now. Please refresh the page or contact hospital support.'
  }

  const pendingRequests = requestsData?.pending ?? []
  const rejectedRequests = requestsData?.rejected ?? []

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/patient"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to my health portal
      </Link>

      {/* Page header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <CalendarDays className="h-6 w-6" />
            </div>

            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                My Appointments
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Request new consultations and track pending, confirmed, and past
                visits (IST · Asia/Kolkata).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {data?.linkedPatient && (
              <>
                <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs">
                  <p className="text-teal-800">Medical Record Number</p>
                  <p className="font-mono text-sm font-bold text-teal-900">
                    {data.linkedPatient.mrn}
                  </p>
                </div>

                {user.profile.role === 'PATIENT' && (
                  <Link
                    href="/dashboard/patient/appointments/new"
                    className="premium-button inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm"
                  >
                    <CalendarPlus className="h-4 w-4" />
                    Book Appointment
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Error state */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="text-sm font-semibold text-red-800">
              Unable to load appointments
            </p>
            <p className="mt-1 text-xs text-red-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Unlinked patient account notice */}
      {data && !data.linkedPatient && (
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="your scheduled appointments and self-service booking"
        />
      )}

      {/* Linked patient appointments & requests */}
      {data && data.linkedPatient && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="premium-card p-5">
              <div className="flex items-center gap-4">
                <div className="premium-icon bg-teal-50 text-teal-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Upcoming Confirmed
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {data.upcoming.length}
                  </p>
                </div>
              </div>
            </div>

            <div className="premium-card p-5">
              <div className="flex items-center gap-4">
                <div className="premium-icon bg-amber-50 text-amber-700">
                  <Hourglass className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Pending Requests
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {pendingRequests.length}
                  </p>
                </div>
              </div>
            </div>

            <div className="premium-card p-5">
              <div className="flex items-center gap-4">
                <div className="premium-icon bg-rose-50 text-rose-700">
                  <XCircle className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Declined Requests
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {rejectedRequests.length}
                  </p>
                </div>
              </div>
            </div>

            <div className="premium-card p-5">
              <div className="flex items-center gap-4">
                <div className="premium-icon bg-slate-100 text-slate-700">
                  <History className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Previous Visits
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {data.previous.length}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Pending Requests Section */}
          {pendingRequests.length > 0 && (
            <section className="premium-card p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="premium-icon bg-amber-50 text-amber-700">
                  <Hourglass className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Pending Verification Requests ({pendingRequests.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Waiting for hospital reception approval. Pending requests
                    are not guaranteed slots until confirmed.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {pendingRequests.map((req) => (
                  <PatientRequestCard key={req.request_id} req={req} />
                ))}
              </div>
            </section>
          )}

          {/* Upcoming Confirmed / Scheduled Appointments */}
          <section className="premium-card p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="premium-icon bg-teal-50 text-teal-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Upcoming Appointments
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Confirmed, scheduled, and active consultations.
                  </p>
                </div>
              </div>
            </div>

            {data.upcoming.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-10 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  No upcoming appointments
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Request an available consultation slot online for reception
                  verification.
                </p>
                {user.profile.role === 'PATIENT' && (
                  <Link
                    href="/dashboard/patient/appointments/new"
                    className="premium-button mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Book Appointment
                  </Link>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {data.upcoming.map((appt) => (
                  <PatientAppointmentCard
                    key={appt.appointment_id}
                    appt={appt}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Declined / Rejected Requests Section */}
          {rejectedRequests.length > 0 && (
            <section className="premium-card p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="premium-icon bg-rose-50 text-rose-700">
                  <XCircle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Declined Appointment Requests ({rejectedRequests.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Review reception feedback below and request another
                    available slot if needed.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {rejectedRequests.map((req) => (
                  <PatientRequestCard key={req.request_id} req={req} />
                ))}
              </div>
            </section>
          )}

          {/* Previous appointments */}
          <section className="premium-card p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="premium-icon bg-slate-100 text-slate-700">
                <History className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Previous Appointments
                </h2>
                <p className="text-xs text-muted-foreground">
                  Completed, cancelled, and past consultation records.
                </p>
              </div>
            </div>

            {data.previous.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-10 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  No previous appointments yet
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Past consultations will appear here after your visit.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.previous.map((appt) => (
                  <PatientAppointmentCard
                    key={appt.appointment_id}
                    appt={appt}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Privacy notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <div>
          <p className="text-sm font-semibold text-[#0F766E]">
            Patient privacy
          </p>
          <p className="mt-0.5 text-xs text-[#0F766E]/80">
            You can only view appointments and requests linked to your own
            verified patient record. Contact hospital reception if any detail
            needs correction.
          </p>
        </div>
      </div>
    </div>
  )
}
