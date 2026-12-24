import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  CheckCircle2,
  Stethoscope,
  UserRound,
  ShieldCheck,
  AlertCircle,
  Filter,
  PenLine,
  Eye,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getAppointments } from '@/lib/appointments/queries'
import { getEncounters } from '@/lib/encounters/queries'
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_META,
  formatISTDate,
  formatISTTime,
  getISTDateString,
  getISTTodayDateString,
} from '@/lib/appointments/utils'
import { AppointmentStatusBadge } from '@/components/appointments/status-badge'
import { StartConsultationButton } from '@/components/encounters/start-consultation-button'
import type { ClinicalEncounterSummary } from '@/types/database'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Doctor Appointments',
}

const BASE_PATH = '/dashboard/doctor/appointments'

type PageProps = {
  searchParams: Promise<{
    view?: string
    status?: string
  }>
}

export default function DoctorAppointmentsPage({ searchParams }: PageProps) {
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
            Loading your appointment queue...
          </p>
        </div>
      }
    >
      <DoctorAppointmentsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function DoctorAppointmentsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const rawView = typeof params.view === 'string' ? params.view.trim() : 'today'
  const view: 'today' | 'upcoming' | 'all' =
    rawView === 'upcoming' || rawView === 'all' ? rawView : 'today'
  const statusFilter =
    typeof params.status === 'string' ? params.status.trim() : ''

  const now = new Date()
  const nowMs = now.getTime()
  const todayIST = getISTTodayDateString(now)
  const serverNowIso = now.toISOString()

  let result: Awaited<ReturnType<typeof getAppointments>> | null = null
  let encountersList: ClinicalEncounterSummary[] = []
  let errorMessage = ''

  try {
    const [apptRes, encRes] = await Promise.all([
      getAppointments({ status: statusFilter }),
      getEncounters().catch(() => null),
    ])
    result = apptRes
    encountersList = encRes?.allEncounters ?? []
  } catch {
    errorMessage =
      'Unable to load your assigned appointments right now. Please refresh and try again.'
  }

  const encounterByAppointmentId = new Map<string, ClinicalEncounterSummary>()
  for (const enc of encountersList) {
    if (enc.appointment_id && enc.status !== 'CANCELLED') {
      encounterByAppointmentId.set(enc.appointment_id, enc)
    }
  }

  const allAppointments = result?.allAppointments ?? []
  const statusFiltered = result?.appointments ?? []

  // Today's queue (chronological ascending so earliest / next patient is first)
  const todaysQueue = statusFiltered
    .filter((appt) => getISTDateString(appt.scheduled_at) === todayIST)
    .sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at))

  // Upcoming appointments (future active appointments, soonest first)
  const upcomingQueue = statusFiltered
    .filter(
      (appt) =>
        (appt.status === 'SCHEDULED' ||
          appt.status === 'CONFIRMED' ||
          appt.status === 'IN_PROGRESS') &&
        (appt.status === 'IN_PROGRESS' || Date.parse(appt.scheduled_at) >= nowMs)
    )
    .sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at))

  const displayedAppointments =
    view === 'today'
      ? todaysQueue
      : view === 'upcoming'
        ? upcomingQueue
        : statusFiltered

  // Summary counts across all assigned appointments
  const todayActiveCount = allAppointments.filter(
    (a) =>
      getISTDateString(a.scheduled_at) === todayIST &&
      a.status !== 'CANCELLED' &&
      a.status !== 'NO_SHOW'
  ).length

  const inProgressCount = allAppointments.filter(
    (a) => a.status === 'IN_PROGRESS'
  ).length

  const upcomingTotalCount = allAppointments.filter(
    (a) =>
      (a.status === 'SCHEDULED' || a.status === 'CONFIRMED') &&
      Date.parse(a.scheduled_at) >= nowMs
  ).length

  const completedTodayCount = allAppointments.filter(
    (a) =>
      getISTDateString(a.scheduled_at) === todayIST && a.status === 'COMPLETED'
  ).length

  const isAdminPreview = user.profile.role === 'ADMIN'

  function viewHref(nextView: 'today' | 'upcoming' | 'all') {
    const q = new URLSearchParams()
    q.set('view', nextView)
    if (result?.filters.status) {
      q.set('status', result.filters.status)
    }
    return `${BASE_PATH}?${q.toString()}`
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/doctor"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to clinical overview
      </Link>

      {/* Page header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <Stethoscope className="h-6 w-6" />
            </div>

            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                My Appointment Queue
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Dr. {user.profile.full_name} · Manage today&apos;s consultations
                and assigned appointments (IST).
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-medium text-teal-900">
            Today (IST): {formatISTDate(todayIST)}
          </div>
        </div>
      </div>

      {/* Role-scoped access info */}
      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="text-sm font-semibold text-teal-900">
            {isAdminPreview
              ? 'Administrator clinical queue view'
              : 'Assigned-patient access enforced'}
          </p>
          <p className="mt-0.5 text-xs text-teal-800">
            {isAdminPreview
              ? 'Signed in as Administrator. Showing scheduled appointments across doctors.'
              : 'You are viewing only appointments assigned to you, with patient details permitted for consultation workflow.'}
          </p>
        </div>
      </div>

      {/* Summary stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="premium-card p-5">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Today&apos;s Queue
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {result ? todayActiveCount : '—'}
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
                {result ? inProgressCount : '—'}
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
                Upcoming
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {result ? upcomingTotalCount : '—'}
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
                {result ? completedTodayCount : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Queue view tabs & status filter */}
      <div className="premium-card overflow-hidden">
        <div className="flex flex-col gap-4 border-b p-5 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Appointment queue view"
            className="inline-flex flex-wrap gap-2"
          >
            {(
              [
                {
                  key: 'today',
                  label: `Today's Appointments (${todaysQueue.length})`,
                },
                {
                  key: 'upcoming',
                  label: `Upcoming (${upcomingQueue.length})`,
                },
                {
                  key: 'all',
                  label: `All Assigned (${statusFiltered.length})`,
                },
              ] as const
            ).map((tab) => {
              const active = view === tab.key
              return (
                <Link
                  key={tab.key}
                  href={viewHref(tab.key)}
                  role="tab"
                  aria-selected={active}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'border border-border bg-background text-muted-foreground hover:bg-slate-50 hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </Link>
              )
            })}
          </div>

          <form
            action={BASE_PATH}
            method="get"
            className="flex flex-wrap items-center gap-2"
          >
            <input type="hidden" name="view" value={view} />
            <select
              name="status"
              aria-label="Filter by appointment status"
              defaultValue={result?.filters.status ?? ''}
              className="premium-input border bg-background px-3 py-2 text-xs outline-none"
            >
              <option value="">All Statuses</option>
              {APPOINTMENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {APPOINTMENT_STATUS_META[st].label}
                </option>
              ))}
            </select>

            <button
              type="submit"
              className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Filter className="h-3.5 w-3.5" />
              Filter
            </button>

            {result?.filters.status && (
              <Link
                href={`${BASE_PATH}?view=${view}`}
                className="text-xs font-medium text-brand-primary hover:underline"
              >
                Clear
              </Link>
            )}
          </form>
        </div>

        {/* Error state */}
        {errorMessage && (
          <div
            role="alert"
            className="m-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Empty state */}
        {result && displayedAppointments.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <CalendarDays className="h-6 w-6" />
            </div>

            <h2 className="font-semibold text-[#0F172A]">
              {view === 'today'
                ? 'No appointments scheduled for today'
                : view === 'upcoming'
                  ? 'No upcoming appointments'
                  : 'No assigned appointments found'}
            </h2>

            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {result.filters.status
                ? 'No appointments match the selected status filter.'
                : view === 'today'
                  ? 'Check the Upcoming or All Assigned tabs to view other scheduled consultations.'
                  : 'Appointments booked for you by reception will appear here automatically.'}
            </p>
          </div>
        )}

        {/* Doctor appointment queue list */}
        {result && displayedAppointments.length > 0 && (
          <div className="divide-y">
            {displayedAppointments.map((appt) => (
              <div
                key={appt.appointment_id}
                className="flex flex-col gap-4 p-5 transition-colors hover:bg-slate-50/60 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <UserRound className="h-5 w-5" />
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-semibold text-[#0F172A]">
                        {appt.patient_name}
                      </h3>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                        {appt.patient_mrn}
                      </span>
                      <AppointmentStatusBadge status={appt.status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                        {formatISTDate(appt.scheduled_at)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <Clock className="h-3.5 w-3.5 text-teal-700" />
                        {formatISTTime(appt.scheduled_at)} IST (
                        {appt.duration_minutes} min)
                      </span>
                      <span>{appt.department_name}</span>
                      {isAdminPreview && (
                        <span>Assigned: Dr. {appt.doctor_name}</span>
                      )}
                    </div>

                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        Reason:{' '}
                      </span>
                      {appt.reason?.trim() || 'Not specified'}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 pl-15 lg:pl-0">
                  {(() => {
                    const linkedEncounter = encounterByAppointmentId.get(
                      appt.appointment_id
                    )

                    if (
                      appt.status === 'SCHEDULED' ||
                      appt.status === 'CONFIRMED'
                    ) {
                      return (
                        <StartConsultationButton
                          mode="opd"
                          appointmentId={appt.appointment_id}
                          scheduledAt={appt.scheduled_at}
                          serverNowIso={serverNowIso}
                          label="Start Consultation"
                        />
                      )
                    }

                    if (appt.status === 'IN_PROGRESS') {
                      if (linkedEncounter) {
                        return (
                          <Link
                            href={`/dashboard/doctor/encounters/${linkedEncounter.encounter_id}`}
                            className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                          >
                            <PenLine className="h-3.5 w-3.5" />
                            Resume Consultation
                          </Link>
                        )
                      }

                      return (
                        <StartConsultationButton
                          mode="opd"
                          appointmentId={appt.appointment_id}
                          scheduledAt={appt.scheduled_at}
                          serverNowIso={serverNowIso}
                          label="Open Consultation"
                        />
                      )
                    }

                    if (appt.status === 'COMPLETED' && linkedEncounter) {
                      return (
                        <Link
                          href={`/dashboard/doctor/encounters/${linkedEncounter.encounter_id}`}
                          className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Consultation
                        </Link>
                      )
                    }

                    return (
                      <span className="text-xs text-muted-foreground">
                        No further actions
                      </span>
                    )
                  })()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
