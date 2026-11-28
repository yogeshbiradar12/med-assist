import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import { FlaskConical, ClipboardList, Activity, CheckCircle2 } from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Lab Dashboard' }

export default async function LabDashboardPage() {
  const user = await requirePageAuth('/dashboard/lab')
  const supabase = await createClient()

  const [
    { count: pendingOrders },
    { count: inProgressOrders },
    { count: completedToday },
    { count: criticalResults },
  ] = await Promise.all([
    supabase.from('lab_orders').select('*', { count: 'exact', head: true }).eq('status', 'PENDING'),
    supabase.from('lab_orders').select('*', { count: 'exact', head: true }).eq('status', 'IN_PROGRESS'),
    supabase.from('lab_orders').select('*', { count: 'exact', head: true }).eq('status', 'COMPLETED')
      .gte('ordered_at', new Date().toISOString().split('T')[0]),
    supabase.from('lab_results').select('*', { count: 'exact', head: true }).eq('status', 'CRITICAL'),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Laboratory Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome, {user.profile.full_name}. Here&apos;s the lab workload summary.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending Orders" value={pendingOrders ?? 0} icon={ClipboardList} note="Awaiting processing" />
        <StatCard label="In Progress" value={inProgressOrders ?? 0} icon={Activity} bg="bg-orange-100" color="text-orange-700" />
        <StatCard label="Completed Today" value={completedToday ?? 0} icon={CheckCircle2} bg="bg-green-100" color="text-green-700" />
        <StatCard
          label="Critical Results"
          value={criticalResults ?? 0}
          icon={FlaskConical}
          bg="bg-red-100"
          color="text-[#DC2626]"
          note="Requires immediate review"
        />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Laboratory Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ComingSoonCard title="Pending Lab Orders" description="View all pending test orders with patient details." />
          <ComingSoonCard title="Sample Collection" description="Mark samples as collected and track processing." />
          <ComingSoonCard title="Enter Results" description="Enter test values with normal/abnormal/critical flags." />
          <ComingSoonCard title="Completed Tests" description="Browse historical results and reports." />
        </div>
      </div>
    </div>
  )
}
