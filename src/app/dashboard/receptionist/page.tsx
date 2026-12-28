import Link from 'next/link'
import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import {
  getPendingAppointmentRequestsCount,
  getTodayAppointmentStats,
} from '@/lib/appointments/queries'
import { getWardAndBedDashboardStats } from '@/lib/wards/queries'
import { StatCard } from '@/components/dashboard/shell'
import {
  Users,
  CalendarDays,
  Bed,
  Hourglass,
  ArrowRight,
  CalendarPlus,
} from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Receptionist Dashboard' }

export default async function ReceptionistDashboardPage() {
  const user = await requirePageAuth('/dashboard/receptionist')
  const supabase = await createClient()

  const [
    todayAppointmentStats,
    pendingRequestsStats,
    wardStats,
    { count: totalPatients },
  ] = await Promise.all([
    getTodayAppointmentStats(),
    getPendingAppointmentRequestsCount(),
    getWardAndBedDashboardStats(),
    supabase.from('patients').select('*', { count: 'exact', head: true }),
  ])

  const todayApptNote =
    todayAppointmentStats.totalCount > todayAppointmentStats.activeCount
      ? `${todayAppointmentStats.totalCount} total today (IST)`
      : 'Active today (IST)'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Reception Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome, {user.profile.full_name}. Manage patient registrations and appointments.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Today's Appointments"
          value={todayAppointmentStats.activeCount}
          icon={CalendarDays}
          note={todayApptNote}
        />
        <StatCard
          label="Available Beds"
          value={wardStats.availableBeds}
          icon={Bed}
          bg="bg-green-100"
          color="text-green-700"
          note={`${wardStats.occupiedBeds}/${wardStats.totalBeds} occupied (${wardStats.occupancyPercentage}%) · ${wardStats.activeWards} wards`}
        />
        <StatCard label="Total Patients" value={totalPatients ?? 0} icon={Users} bg="bg-sky-100" color="text-sky-700" />
        <StatCard
          label="Pending Requests"
          value={pendingRequestsStats.error ? '—' : pendingRequestsStats.count}
          icon={Hourglass}
          bg="bg-amber-100"
          color="text-amber-700"
          note={
            pendingRequestsStats.count > 0
              ? 'Awaiting reception verification'
              : 'All requests reviewed'
          }
        />
      </div>

      {pendingRequestsStats.count > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Hourglass className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                {pendingRequestsStats.count} patient appointment{' '}
                {pendingRequestsStats.count === 1 ? 'request' : 'requests'}{' '}
                awaiting verification
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                Review and approve or decline self-service requests so confirmed
                appointments appear in doctors&apos; queues.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/receptionist/appointments?reqStatus=PENDING#requests"
            className="premium-button inline-flex shrink-0 items-center gap-1.5 px-4 py-2 text-xs"
          >
            Review Requests
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Reception Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-700">
                <Users className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Patient Directory &amp; Portal Linking
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Register new patients, search medical records, and link verified patient portal accounts.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link
                href="/dashboard/receptionist/patients"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Directory
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/dashboard/receptionist/patients/new"
                className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                Register New
              </Link>
            </div>
          </div>
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <CalendarDays className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Appointment Scheduling
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Book appointments directly, verify patient booking requests, and
                manage consultation statuses in IST.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link
                href="/dashboard/receptionist/appointments"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Manage
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/dashboard/receptionist/appointments/new"
                className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Book New
              </Link>
            </div>
          </div>
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-700">
                <Bed className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Patient Admissions
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Admit registered patients, allocate available beds, and process bed transfers.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link
                href="/dashboard/receptionist/admissions"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Admissions
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/dashboard/receptionist/admissions/new"
                className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                Admit New
              </Link>
            </div>
          </div>
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-green-50 text-green-700">
                <Bed className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Bed Availability
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Live view of ward capacity and available beds across the hospital.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/receptionist/beds"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Check Beds
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
