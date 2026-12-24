import Link from 'next/link'
import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { getTodayAppointmentStats } from '@/lib/appointments/queries'
import { getAdmissionStats } from '@/lib/admissions/queries'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import {
  CalendarDays,
  Pill,
  FlaskConical,
  ArrowRight,
  Bed,
} from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Doctor Dashboard' }

export default async function DoctorDashboardPage() {
  const user = await requirePageAuth('/dashboard/doctor')
  const supabase = await createClient()

  const [
    todayAppointmentStats,
    admissionStats,
    { count: pendingPrescriptions },
    { count: pendingLabOrders },
  ] = await Promise.all([
    getTodayAppointmentStats(user.id),
    getAdmissionStats().catch(() => ({
      activeCount: 0,
      dischargedCount: 0,
      transferredCount: 0,
      totalCount: 0,
    })),
    supabase
      .from('prescriptions')
      .select('*', { count: 'exact', head: true })
      .eq('doctor_id', user.id)
      .eq('status', 'PENDING'),
    supabase
      .from('lab_orders')
      .select('*', { count: 'exact', head: true })
      .eq('ordered_by', user.id)
      .eq('status', 'PENDING'),
  ])

  const todayApptNote =
    todayAppointmentStats.totalCount > todayAppointmentStats.activeCount
      ? `${todayAppointmentStats.totalCount} total today (IST)`
      : 'Scheduled for today (IST)'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Clinical Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Good day, Dr. {user.profile.full_name.split(' ')[0]}. Here&apos;s your clinical summary.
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
          label="Admitted Patients"
          value={admissionStats.activeCount}
          icon={Bed}
          bg="bg-sky-100"
          color="text-sky-700"
          note="Currently under your care"
        />
        <StatCard label="Pending Prescriptions" value={pendingPrescriptions ?? 0} icon={Pill} bg="bg-green-100" color="text-green-700" />
        <StatCard label="Pending Lab Orders" value={pendingLabOrders ?? 0} icon={FlaskConical} bg="bg-blue-100" color="text-blue-700" />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Clinical Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <CalendarDays className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Appointment Schedule
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View your assigned appointment queue, start consultations, and complete visits.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/doctor/appointments"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Queue
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-700">
                <Bed className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Admitted Patients
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Review assigned inpatients, ward allocations, and issue clinical discharges.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/doctor/admissions"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Manage Admissions
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
          <ComingSoonCard title="Patient Encounters" description="Start and complete clinical encounters with SOAP notes." />
          <ComingSoonCard title="Prescriptions" description="Write and review prescriptions for your patients." />
          <ComingSoonCard title="Lab Orders" description="Order and review diagnostic laboratory tests." />
          <ComingSoonCard title="My Patients" description="View your assigned patient list and medical histories." />
        </div>
      </div>
    </div>
  )
}
