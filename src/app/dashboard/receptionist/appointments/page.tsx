import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Search,
  Clock,
  CheckCircle2,
  Stethoscope,
  UserRound,
  Filter,
  AlertCircle,
  Hourglass,
  Inbox,
  Phone,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getAppointments,
  getBookingDoctors,
  getReceptionistAppointmentRequests,
} from '@/lib/appointments/queries'
import {
  APPOINTMENT_REQUEST_STATUSES,
  APPOINTMENT_REQUEST_STATUS_META,
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_META,
  formatISTDate,
  formatISTDateTime,
  formatISTTime,
  getISTDateString,
  getISTTodayDateString,
} from '@/lib/appointments/utils'
import { AppointmentStatusBadge } from '@/components/appointments/status-badge'
import { AppointmentRequestStatusBadge } from '@/components/appointments/request-status-badge'
import { AppointmentStatusActions } from '@/components/appointments/status-action-buttons'
import { AppointmentRequestVerificationActions } from '@/components/appointments/request-verification-actions'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Appointment Management',
}

const BASE_PATH = '/dashboard/receptionist/appointments'

type PageProps = {
  searchParams: Promise<{
    q?: string
    date?: string
    doctor?: string
    status?: string
    reqStatus?: string
  }>
}

export default function ReceptionistAppointmentsPage({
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
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading appointments...
          </p>
        </div>
      }
    >
      <ReceptionistAppointmentsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function ReceptionistAppointmentsContent({
  searchParams,
}: PageProps) {
  await requirePageAuth(BASE_PATH)

  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const date = typeof params.date === 'string' ? params.date.trim() : ''
  const doctorId =
    typeof params.doctor === 'string' ? params.doctor.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''
  const reqStatus =
    typeof params.reqStatus === 'string' ? params.reqStatus.trim() : ''

  const now = new Date()
  const todayIST = getISTTodayDateString(now)
  const serverNowIso = now.toISOString()

  let appointmentsResult: Awaited<ReturnType<typeof getAppointments>> | null =
    null
  let bookingDoctors: Awaited<ReturnType<typeof getBookingDoctors>> = []
  let requestsResult: Awaited<
    ReturnType<typeof getReceptionistAppointmentRequests>
  > | null = null
  let errorMessage = ''

  try {
    const [appts, doctors, reqs] = await Promise.all([
      getAppointments({
        search,
        date,
        doctorId,
        status,
      }),
      getBookingDoctors().catch(() => []),
      getReceptionistAppointmentRequests(reqStatus).catch(() => null),
    ])
    appointmentsResult = appts
    bookingDoctors = doctors
    requestsResult = reqs
  } catch {
    errorMessage =
      'Unable to load appointments right now. Please refresh and try again.'
  }

  const allAppointments = appointmentsResult?.allAppointments ?? []
  const filteredAppointments = appointmentsResult?.appointments ?? []

  // Build unique doctor filter options from booking doctors + existing appointments
  const doctorMap = new Map<string, { id: string; label: string }>()
  for (const doc of bookingDoctors) {
    doctorMap.set(doc.doctor_id, {
      id: doc.doctor_id,
      label: `${doc.doctor_name} (${doc.department_name})`,
    })
  }
  for (const appt of allAppointments) {
    if (!doctorMap.has(appt.doctor_id)) {
      doctorMap.set(appt.doctor_id, {
        id: appt.doctor_id,
        label: `${appt.doctor_name} (${appt.department_name})`,
      })
    }
  }
  const doctorOptions = Array.from(doctorMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label)
  )

  // Summary counts in Asia/Kolkata
  const todayCount = allAppointments.filter(
    (a) =>
      getISTDateString(a.scheduled_at) === todayIST &&
      a.status !== 'CANCELLED' &&
      a.status !== 'NO_SHOW'
  ).length

  const upcomingCount = allAppointments.filter(
    (a) =>
      (a.status === 'SCHEDULED' || a.status === 'CONFIRMED') &&
      Date.parse(a.scheduled_at) >= now.getTime()
  ).length

  const inProgressCount = allAppointments.filter(
    (a) => a.status === 'IN_PROGRESS'
  ).length

  const completedTodayCount = allAppointments.filter(
    (a) =>
      getISTDateString(a.scheduled_at) === todayIST && a.status === 'COMPLETED'
  ).length

  const hasActiveFilters = Boolean(
    appointmentsResult?.filters.search ||
      appointmentsResult?.filters.date ||
      appointmentsResult?.filters.doctorId ||
      appointmentsResult?.filters.status
  )

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/receptionist"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to dashboard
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
                Appointment Management
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Book, confirm, cancel, and track patient appointments (IST ·
                Asia/Kolkata).
              </p>
            </div>
          </div>

          <Link
            href={`${BASE_PATH}/new`}
            className="premium-button inline-flex items-center justify-center gap-2 px-5 py-3 text-sm"
          >
            <CalendarPlus className="h-4 w-4" />
            Book Appointment
          </Link>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="premium-card p-5">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Today (IST)
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {appointmentsResult ? todayCount : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Upcoming Active
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {appointmentsResult ? upcomingCount : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-amber-50 text-amber-700">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                In Progress
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {appointmentsResult ? inProgressCount : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Completed Today
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {appointmentsResult ? completedTodayCount : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Patient Appointment Requests Verification Queue */}
      <section id="requests" className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="premium-icon bg-amber-50 text-amber-700">
                <Hourglass className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Appointment Requests
                  </h2>
                  {requestsResult && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        requestsResult.pendingCount > 0
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {requestsResult.pendingCount} Pending
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Verify patient self-service booking requests before confirming
                  slots into the doctor&apos;s queue.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Link
                href={`${BASE_PATH}#requests`}
                className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                  !requestsResult?.statusFilter
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-border bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                All
              </Link>
              {APPOINTMENT_REQUEST_STATUSES.map((st) => (
                <Link
                  key={st}
                  href={`${BASE_PATH}?reqStatus=${st}#requests`}
                  className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                    requestsResult?.statusFilter === st
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-border bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {APPOINTMENT_REQUEST_STATUS_META[st].label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {!requestsResult ? (
          <div className="p-6 text-xs text-muted-foreground">
            Appointment request verification queue will load once migration 029
            is applied.
          </div>
        ) : requestsResult.requests.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-10 text-center">
            <div className="premium-icon mb-3 bg-slate-100 text-slate-500">
              <Inbox className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-[#0F172A]">
              {requestsResult.statusFilter
                ? `No ${APPOINTMENT_REQUEST_STATUS_META[requestsResult.statusFilter].label.toLowerCase()} requests`
                : 'No patient appointment requests yet'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Self-service booking requests submitted by linked patients will
              appear here for verification.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Patient
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Requested Doctor &amp; Dept
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Requested Slot (IST)
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Consultation Reason
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Submitted &amp; Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Verification
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {requestsResult.requests.map((req) => (
                  <tr
                    key={req.request_id}
                    className={`align-top transition-colors ${
                      req.status === 'PENDING'
                        ? 'bg-amber-50/30 hover:bg-amber-50/60'
                        : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="px-5 py-4">
                      <Link
                        href={`/dashboard/receptionist/patients/${req.patient_id}`}
                        prefetch={false}
                        className="font-semibold text-[#0F172A] hover:text-teal-700 hover:underline"
                      >
                        {req.patient_name}
                      </Link>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {req.patient_mrn}
                      </p>
                      {(() => {
                        const phone = req.patient_phone?.trim() ?? ''
                        const telHref = phone.replace(/[^\d+]/g, '')
                        if (phone && /\d/.test(telHref)) {
                          return (
                            <a
                              href={`tel:${telHref}`}
                              className="mt-1 inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-teal-700 hover:underline"
                            >
                              <Phone className="h-3.5 w-3.5 shrink-0" />
                              <span>{phone}</span>
                            </a>
                          )
                        }
                        return (
                          <p className="mt-1 inline-flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground">
                            <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>Not provided</span>
                          </p>
                        )
                      })()}
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-medium text-[#0F172A]">
                        Dr. {req.doctor_name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {req.department_name}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      <p className="font-medium text-[#0F172A]">
                        {formatISTDate(req.requested_at)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatISTTime(req.requested_at)} ·{' '}
                        {req.duration_minutes} min
                      </p>
                    </td>

                    <td className="max-w-xs px-5 py-4">
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                        {req.reason?.trim() || (
                          <span className="text-muted-foreground">
                            Not specified
                          </span>
                        )}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 space-y-1.5">
                      <AppointmentRequestStatusBadge status={req.status} />
                      <p className="text-[11px] text-muted-foreground">
                        {formatISTDateTime(req.created_at)} IST
                      </p>
                    </td>

                    <td className="min-w-[240px] px-5 py-4">
                      <AppointmentRequestVerificationActions
                        requestId={req.request_id}
                        status={req.status}
                        reviewedByName={req.reviewed_by_name}
                        reviewedAt={req.reviewed_at}
                        rejectionReason={req.rejection_reason}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Filters and appointment listing */}
      <div className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12">
              <div className="relative lg:col-span-4">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  aria-label="Search by patient name or MRN"
                  defaultValue={appointmentsResult?.filters.search ?? search}
                  maxLength={100}
                  placeholder="Search patient name, MRN, or doctor..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="lg:col-span-2">
                <input
                  type="date"
                  name="date"
                  aria-label="Filter by appointment date"
                  defaultValue={appointmentsResult?.filters.date ?? ''}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                />
              </div>

              <div className="lg:col-span-3">
                <select
                  name="doctor"
                  aria-label="Filter by doctor"
                  defaultValue={appointmentsResult?.filters.doctorId ?? ''}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Doctors</option>
                  {doctorOptions.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <select
                  name="status"
                  aria-label="Filter by status"
                  defaultValue={appointmentsResult?.filters.status ?? ''}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Statuses</option>
                  {APPOINTMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {APPOINTMENT_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="premium-button inline-flex items-center gap-2 px-4 py-2 text-sm"
                >
                  <Filter className="h-4 w-4" />
                  Apply Filters
                </button>

                <Link
                  href={`${BASE_PATH}?date=${todayIST}`}
                  className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-sm"
                >
                  <CalendarDays className="h-4 w-4 text-teal-700" />
                  Today ({formatISTDate(todayIST)})
                </Link>

                {hasActiveFilters && (
                  <Link
                    href={BASE_PATH}
                    className="premium-button-outline inline-flex items-center px-3.5 py-2 text-sm"
                  >
                    Clear
                  </Link>
                )}
              </div>

              {appointmentsResult && (
                <p className="text-xs text-muted-foreground">
                  Showing {filteredAppointments.length} of{' '}
                  {allAppointments.length} appointments
                </p>
              )}
            </div>
          </form>
        </div>

        {/* Error state */}
        {errorMessage && (
          <div
            role="alert"
            className="m-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Empty state */}
        {appointmentsResult && filteredAppointments.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <CalendarDays className="h-6 w-6" />
            </div>

            <h2 className="font-semibold text-[#0F172A]">
              No appointments found
            </h2>

            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasActiveFilters
                ? 'Try adjusting your search query, date, doctor, or status filter.'
                : 'Book your first appointment for a registered patient to get started.'}
            </p>

            {!hasActiveFilters && (
              <Link
                href={`${BASE_PATH}/new`}
                className="premium-button mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm"
              >
                <CalendarPlus className="h-4 w-4" />
                Book Appointment
              </Link>
            )}
          </div>
        )}

        {/* Appointments table */}
        {appointmentsResult && filteredAppointments.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Patient
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Doctor &amp; Department
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Date &amp; Time (IST)
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Reason
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredAppointments.map((appt) => (
                  <tr
                    key={appt.appointment_id}
                    className="align-top transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                          <UserRound className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/dashboard/receptionist/patients/${appt.patient_id}`}
                            prefetch={false}
                            className="font-semibold text-[#0F172A] hover:text-teal-700 hover:underline"
                          >
                            {appt.patient_name}
                          </Link>
                          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                            {appt.patient_mrn}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-medium text-[#0F172A]">
                        Dr. {appt.doctor_name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {appt.department_name}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      <p className="font-medium text-[#0F172A]">
                        {formatISTDate(appt.scheduled_at)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatISTTime(appt.scheduled_at)} ·{' '}
                        {appt.duration_minutes} min
                      </p>
                    </td>

                    <td className="max-w-xs px-5 py-4">
                      <p className="line-clamp-2 text-xs leading-relaxed text-foreground">
                        {appt.reason?.trim() || (
                          <span className="text-muted-foreground">
                            Not specified
                          </span>
                        )}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <AppointmentStatusBadge status={appt.status} />
                    </td>

                    <td className="min-w-[210px] px-5 py-4">
                      <AppointmentStatusActions
                        appointmentId={appt.appointment_id}
                        currentStatus={appt.status}
                        scheduledAt={appt.scheduled_at}
                        mode="receptionist"
                        serverNowIso={serverNowIso}
                      />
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
