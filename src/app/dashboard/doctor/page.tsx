import Link from 'next/link'
import { requirePageAuth } from '@/lib/auth/authorization'
import { getTodayAppointmentStats } from '@/lib/appointments/queries'
import { getAdmissionStats } from '@/lib/admissions/queries'
import { getDoctorConsultationStats } from '@/lib/encounters/queries'
import { getDoctorPrescriptionStats } from '@/lib/prescriptions/queries'
import { getLabDashboardStats } from '@/lib/laboratory/queries'
import { StatCard } from '@/components/dashboard/shell'
import {
  CalendarDays,
  Heart,
  Stethoscope,
  CheckCircle2,
  ArrowRight,
  Bed,
  Pill,
  FlaskConical,
} from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Doctor Dashboard' }

export default async function DoctorDashboardPage() {
  const user = await requirePageAuth('/dashboard/doctor')

  const [
    consultationStats,
    prescriptionStats,
    labStats,
    fallbackApptStats,
    fallbackAdmStats,
  ] = await Promise.all([
    getDoctorConsultationStats().catch(() => null),
    getDoctorPrescriptionStats().catch(() => null),
    getLabDashboardStats().catch(() => null),
    getTodayAppointmentStats(user.id),
    getAdmissionStats().catch(() => ({
      activeCount: 0,
      dischargedCount: 0,
      transferredCount: 0,
      totalCount: 0,
    })),
  ])

  const todayAppointments =
    consultationStats?.todayAppointments ?? fallbackApptStats.activeCount
  const assignedPatients = consultationStats?.assignedPatients ?? 0
  const activeAdmissions =
    consultationStats?.activeAdmissions ?? fallbackAdmStats.activeCount
  const openConsultations = consultationStats?.openEncounters ?? 0
  const completedConsultations = consultationStats?.completedEncounters ?? 0
  const totalPrescriptions = prescriptionStats?.totalPrescriptions ?? 0
  const pendingPrescriptions = prescriptionStats?.pendingPrescriptions ?? 0

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Clinical Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Good day, Dr. {user.profile.full_name.split(' ')[0]}. Here&apos;s your clinical summary.
        </p>
      </div>

      {/* Role-scoped clinical statistics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Today's Appointments"
          value={todayAppointments}
          icon={CalendarDays}
          note="Active today (IST)"
        />
        <StatCard
          label="Assigned Patients"
          value={assignedPatients}
          icon={Heart}
          bg="bg-rose-100"
          color="text-rose-700"
          note="OPD & IPD care"
        />
        <StatCard
          label="Active Admissions"
          value={activeAdmissions}
          icon={Bed}
          bg="bg-sky-100"
          color="text-sky-700"
          note="Currently under care"
        />
        <StatCard
          label="Open Consultations"
          value={openConsultations}
          icon={Stethoscope}
          bg="bg-amber-100"
          color="text-amber-700"
          note="In progress"
        />
        <StatCard
          label="Completed Consultations"
          value={completedConsultations}
          icon={CheckCircle2}
          bg="bg-green-100"
          color="text-green-700"
          note="Finalized encounters"
        />
        <StatCard
          label="Prescriptions Issued"
          value={prescriptionStats ? totalPrescriptions : '—'}
          icon={Pill}
          bg="bg-emerald-100"
          color="text-emerald-700"
          note={
            prescriptionStats
              ? `${pendingPrescriptions} pending dispensing`
              : 'Apply migration 026'
          }
        />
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
                View your assigned OPD queue and launch clinical consultations directly.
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
                Review assigned IPD inpatients, conduct ward consultations, and issue discharges.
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

          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                <Stethoscope className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Clinical Encounters
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Document chief complaints, diagnoses, and treatment plans for OPD and IPD visits.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/doctor/encounters"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Encounters
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
                <Heart className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                My Patients
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View your assigned OPD and IPD patients with authorized consultation history.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/doctor/patients"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View My Patients
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <Pill className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Prescriptions
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Generate clinical prescriptions from the pharmacy catalog and print patient copies.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/doctor/prescriptions"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Prescriptions
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                <FlaskConical className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Lab Orders
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Order diagnostic laboratory tests and review finalized reports
                {labStats
                  ? ` (${labStats.pendingOrders + labStats.inProgressOrders} active · ${labStats.completedOrders} completed).`
                  : '.'}
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/doctor/lab-orders"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Lab Orders
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
