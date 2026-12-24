
import Link from 'next/link'
import { Suspense } from 'react'
import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import {
  StatCard,
  ComingSoonCard,
} from '@/components/dashboard/shell'
import {
  CalendarDays,
  Pill,
  FlaskConical,
  Bell,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  Bed,
} from 'lucide-react'

export const metadata = {
  title: 'Patient Portal',
}

type PatientRecord = {
  id: string
}

export default function PatientDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-8 w-48 rounded bg-slate-200" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-28 rounded-xl border bg-slate-100"
              />
            ))}
          </div>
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
  const supabase = await createClient()

  // Retrieve the patient record belonging to the current user.
  const {
    data: patientRecord,
    error: patientError,
  } = await supabase
    .from('patients')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle()
    .overrideTypes<PatientRecord, { merge: false }>()

  const patientId = patientRecord?.id

  if (patientError) {
    console.error(
      'Patient record lookup failed:',
      patientError.code
    )
  }

  // Retrieve dashboard statistics in parallel.
  const [
    appointmentsResult,
    prescriptionsResult,
    labResultsResult,
    notificationsResult,
  ] = await Promise.all([
    patientId
      ? supabase
          .from('appointments')
          .select('*', { count: 'exact', head: true })
          .eq('patient_id', patientId)
      : Promise.resolve({
          count: null,
          error: null,
        }),

    patientId
      ? supabase
          .from('prescriptions')
          .select('*', { count: 'exact', head: true })
          .eq('patient_id', patientId)
      : Promise.resolve({
          count: null,
          error: null,
        }),

    patientId
      ? supabase
          .from('lab_results')
          .select('*', { count: 'exact', head: true })
          .eq('patient_id', patientId)
      : Promise.resolve({
          count: null,
          error: null,
        }),

    supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false),
  ])

  const hasDatabaseError = Boolean(
    patientError ||
      appointmentsResult.error ||
      prescriptionsResult.error ||
      labResultsResult.error ||
      notificationsResult.error
  )

  const statistics = [
    {
      label: 'Appointments',
      result: appointmentsResult,
      icon: CalendarDays,
      bg: 'bg-teal-100',
      color: 'text-teal-700',
    },
    {
      label: 'Prescriptions',
      result: prescriptionsResult,
      icon: Pill,
      bg: 'bg-green-100',
      color: 'text-green-700',
    },
    {
      label: 'Lab Results',
      result: labResultsResult,
      icon: FlaskConical,
      bg: 'bg-blue-100',
      color: 'text-blue-700',
    },
    {
      label: 'Notifications',
      result: notificationsResult,
      icon: Bell,
      bg: 'bg-orange-100',
      color: 'text-orange-700',
    },
  ]

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">
          My Health Portal
        </h1>

        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome, {user.profile.full_name}.
          Here&apos;s your personal health summary.
        </p>
      </div>

      {/* Database error notification */}
      {hasDatabaseError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />

          <div>
            <p className="text-sm font-semibold text-red-800">
              Some information is unavailable
            </p>

            <p className="mt-1 text-xs text-red-700">
              We could not retrieve all your health
              information. Please refresh the page or
              contact hospital support.
            </p>
          </div>
        </div>
      )}

      {/* Missing patient record */}
      {!patientError && !patientRecord && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 p-4">
          <p className="text-sm font-semibold text-amber-800">
            Patient record not yet created
          </p>

          <p className="text-xs text-amber-700 mt-0.5">
            Please visit reception to have your medical
            record created by a staff member.
          </p>
        </div>
      )}

      {/* Dashboard statistics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statistics.map((stat) =>
          stat.result.error || stat.result.count === null ? (
            <div
              key={stat.label}
              className="rounded-xl border border-border bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  {stat.label}
                </p>

                <div className={`rounded-lg p-2 ${stat.bg}`}>
                  <stat.icon
                    className={`h-5 w-5 ${stat.color}`}
                  />
                </div>
              </div>

              <p className="mt-2 text-2xl font-bold text-[#0F172A]">
                —
              </p>

              <p className="mt-1 text-xs text-muted-foreground">
                {stat.result.error
                  ? 'Unable to load'
                  : 'Not available yet'}
              </p>
            </div>
          ) : (
            <StatCard
              key={stat.label}
              label={stat.label}
              value={stat.result.count}
              icon={stat.icon}
              bg={stat.bg}
              color={stat.color}
              note={
                stat.label === 'Notifications'
                  ? 'Unread'
                  : undefined
              }
            />
          )
        )}
      </div>

      {/* Health modules */}
      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">
          Your Health Modules
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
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
            <div className="mt-4">
              <Link
                href="/dashboard/patient/appointments"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Appointments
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
                My Admissions
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View your inpatient ward allocation, admission history, and discharge summaries.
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

          <ComingSoonCard
            title="My Prescriptions"
            description="See your prescribed medicines and dosage instructions."
          />

          <ComingSoonCard
            title="Lab Results"
            description="Access your diagnostic test results."
          />

          <ComingSoonCard
            title="My Invoices"
            description="Review billing statements and payment history."
          />

          <ComingSoonCard
            title="Notifications"
            description="Receive appointment reminders and health alerts."
          />
        </div>
      </div>

      {/* Privacy information */}
      <div className="flex items-start gap-3 rounded-lg bg-[#0F766E]/10 border border-[#0F766E]/20 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />

        <div>
          <p className="text-sm font-semibold text-[#0F766E]">
            Patient privacy
          </p>

          <p className="text-xs text-[#0F766E]/80 mt-0.5">
            MED ASSIST uses authenticated access and
            role-based permissions to help protect
            your medical information.
          </p>
        </div>
      </div>
    </div>
  )
}

