import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import {
  Users, Building2, AlertCircle, FileText,
  Activity, Heart, Shield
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
  ] = await Promise.all([
    supabase.from('profiles').select('*', { count: 'exact', head: true }).neq('role', 'PATIENT'),
    supabase.from('patients').select('*', { count: 'exact', head: true }),
    supabase.from('departments').select('*', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('emergency_requests').select('*', { count: 'exact', head: true }).eq('status', 'PENDING'),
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

      {/* Stats */}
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

      {/* Quick actions */}
      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Administration Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
          <ComingSoonCard
            title="Patient Records"
            description="Full patient registry with search and administrative access."
          />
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
