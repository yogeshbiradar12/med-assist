import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import { Heart, Bed, Activity, ClipboardList } from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nurse Dashboard' }

export default async function NurseDashboardPage() {
  const user = await requirePageAuth('/dashboard/nurse')
  const supabase = await createClient()

  const [
    { count: availableBeds },
    { count: occupiedBeds },
    { count: activeAdmissions },
  ] = await Promise.all([
    supabase.from('beds').select('*', { count: 'exact', head: true }).eq('status', 'AVAILABLE'),
    supabase.from('beds').select('*', { count: 'exact', head: true }).eq('status', 'OCCUPIED'),
    supabase.from('admissions').select('*', { count: 'exact', head: true }).eq('status', 'ADMITTED'),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Nursing Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome, {user.profile.full_name}. Here&apos;s the current ward status.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Admitted Patients" value={activeAdmissions ?? 0} icon={Heart} bg="bg-rose-100" color="text-rose-700" />
        <StatCard label="Available Beds" value={availableBeds ?? 0} icon={Bed} bg="bg-green-100" color="text-green-700" />
        <StatCard label="Occupied Beds" value={occupiedBeds ?? 0} icon={Bed} bg="bg-orange-100" color="text-orange-700" />
        <StatCard label="Vitals Due" value="—" icon={Activity} bg="bg-sky-100" color="text-sky-700" note="Phase 3" />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Nursing Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ComingSoonCard title="Assigned Patients" description="View patients under your care with vital signs and care notes." />
          <ComingSoonCard title="Ward & Bed Map" description="Real-time bed availability across all wards." />
          <ComingSoonCard title="Vitals Recording" description="Enter and track patient vitals with normal/critical alerts." />
          <ComingSoonCard title="Nursing Notes" description="Document care observations and handover notes." />
          <ComingSoonCard title="Care Tasks" description="Manage and check off patient care tasks by shift." />
        </div>
      </div>
    </div>
  )
}
