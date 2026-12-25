import Link from 'next/link'
import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { getWardAndBedDashboardStats } from '@/lib/wards/queries'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import {
  Users,
  Building2,
  AlertCircle,
  Heart,
  Shield,
  Bed,
  Activity,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Admin Dashboard' }

export default async function AdminDashboardPage() {
  const user = await requirePageAuth('/dashboard/admin')
  const supabase = await createClient()

  // Safe queries — RLS enforces admin-only access
  const [
    { count: staffCount },
    { count: patientCount },
    { count: deptCount },
    { count: emergencyCount },
    wardStats,
  ] = await Promise.all([
    supabase.from('profiles').select('*', { count: 'exact', head: true }).neq('role', 'PATIENT'),
    supabase.from('patients').select('*', { count: 'exact', head: true }),
    supabase.from('departments').select('*', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('emergency_requests').select('*', { count: 'exact', head: true }).eq('status', 'PENDING'),
    getWardAndBedDashboardStats(),
  ])

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Hospital Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome back, {user.profile.full_name}. Here&apos;s the system summary.
        </p>
      </div>

      {/* Core hospital stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active Staff" value={staffCount ?? '—'} icon={Users} />
        <StatCard label="Patients" value={patientCount ?? '—'} icon={Heart} bg="bg-rose-100" color="text-rose-700" />
        <StatCard label="Departments" value={deptCount ?? '—'} icon={Building2} bg="bg-sky-100" color="text-sky-700" />
        <StatCard
          label="Emergency Requests"
          value={emergencyCount ?? '—'}
          icon={AlertCircle}
          bg="bg-red-100"
          color="text-[#DC2626]"
          note="Pending"
        />
      </div>

      {/* Ward, Bed & Admission stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Admissions"
          value={wardStats.activeAdmissions}
          icon={Heart}
          bg="bg-teal-100"
          color="text-teal-700"
          note={`Across ${wardStats.activeWards} of ${wardStats.totalWards} wards`}
        />
        <StatCard
          label="Total Beds"
          value={wardStats.totalBeds}
          icon={Bed}
          bg="bg-sky-100"
          color="text-sky-700"
          note={`of ${wardStats.totalDeclaredCapacity} capacity`}
        />
        <StatCard
          label="Available Beds"
          value={wardStats.availableBeds}
          icon={CheckCircle2}
          bg="bg-green-100"
          color="text-green-700"
          note="Ready for admission"
        />
        <StatCard
          label="Occupied Beds"
          value={`${wardStats.occupiedBeds} (${wardStats.occupancyPercentage}%)`}
          icon={Activity}
          bg="bg-orange-100"
          color="text-orange-700"
          note={`${wardStats.reservedBeds} reserved · ${wardStats.maintenanceBeds} maintenance`}
        />
      </div>

      {/* Quick actions */}
      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Administration Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <Bed className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Ward &amp; Bed Management
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Create and edit hospital wards, manage bed inventory, and control operational readiness.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/dashboard/admin/wards"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Manage Wards
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/dashboard/receptionist/admissions"
                className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                Admissions
              </Link>
            </div>
          </div>
          <ComingSoonCard
            title="Staff Management"
            description="Provision accounts, assign roles, and manage staff profiles."
          />
          <ComingSoonCard
            title="Department Configuration"
            description="Manage hospital departments, heads, and schedules."
          />
          <ComingSoonCard
            title="Emergency Command"
            description="Review and approve critical medicine sourcing requests."
          />
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
                <Heart className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Patient Records &amp; Account Linking
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Search registered patients, verify identity, and link or audit patient portal accounts.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/receptionist/patients"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Patient Directory
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
          <ComingSoonCard
            title="Audit Logs"
            description="Review all system events, logins, and data changes."
          />
          <ComingSoonCard
            title="System Settings"
            description="Configure hospital settings, Realtime and integrations."
          />
        </div>
      </div>

      {/* Security notice */}
      <div className="rounded-lg bg-purple-50 border border-purple-200 p-4 flex items-start gap-3">
        <Shield className="h-4 w-4 text-purple-700 mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-semibold text-purple-700">Admin access is fully audited</p>
          <p className="text-xs text-purple-600 mt-0.5">
            All administrative actions are recorded in the audit_logs table with timestamps and user identity.
          </p>
        </div>
      </div>
    </div>
  )
}
