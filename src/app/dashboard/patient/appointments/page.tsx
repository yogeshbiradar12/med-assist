import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Stethoscope,
  Building2,
  ShieldCheck,
  AlertCircle,
  History,
  FileText,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientPortalAppointments } from '@/lib/appointments/queries'
import {
  formatISTWeekdayDate,
  formatISTTime,
} from '@/lib/appointments/utils'
import { AppointmentStatusBadge } from '@/components/appointments/status-badge'
import type { AppointmentSummary } from '@/types/database'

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
          <div className="grid gap-4 sm:grid-cols-2">
            {[1, 2].map((item) => (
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

async function PatientAppointmentsContent() {
  const user = await requirePageAuth('/dashboard/patient/appointments')

  let data: Awaited<ReturnType<typeof getPatientPortalAppointments>> | null =
    null
  let errorMessage = ''

  try {
    data = await getPatientPortalAppointments()
  } catch {
    errorMessage =
      'We could not retrieve your appointments right now. Please refresh the page or contact hospital support.'
  }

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
                View your upcoming and previous hospital consultations (IST ·
                Asia/Kolkata).
              </p>
            </div>
          </div>

          {data?.linkedPatient && (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs">
              <p className="text-teal-800">Medical Record Number</p>
              <p className="font-mono text-sm font-bold text-teal-900">
                {data.linkedPatient.mrn}
              </p>
            </div>
          )}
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

      {/* Unlinked patient account notice (preserved from Patient Dashboard) */}
      {data && !data.linkedPatient && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <p className="text-sm font-semibold text-amber-800">
            Patient record not yet created
          </p>
          <p className="mt-1 text-xs text-amber-700">
            Please visit reception to have your medical record created by a
            staff member. Once your account ({user.profile.full_name}) is linked
            to your verified hospital patient record, your scheduled
            appointments will appear here automatically.
          </p>
        </div>
      )}

      {/* Linked patient appointments */}
      {data && data.linkedPatient && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="premium-card p-5">
              <div className="flex items-center gap-4">
                <div className="premium-icon bg-teal-50 text-teal-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Upcoming Appointments
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {data.upcoming.length}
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
                    Previous Appointments
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {data.previous.length}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Upcoming appointments */}
          <section className="premium-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="premium-icon bg-teal-50 text-teal-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Upcoming Appointments
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Scheduled, confirmed, and active consultations.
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
                  Please contact hospital reception to book a new appointment.
                </p>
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
            You can only view appointments linked to your own verified patient
            record. Contact hospital reception if any detail needs correction.
          </p>
        </div>
      </div>
    </div>
  )
}
