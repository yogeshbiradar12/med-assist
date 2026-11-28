import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import { Users, CalendarDays, Bed, Search } from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Receptionist Dashboard' }

export default async function ReceptionistDashboardPage() {
  const user = await requirePageAuth('/dashboard/receptionist')
  const supabase = await createClient()

  const today = new Date().toISOString().split('T')[0]

  const [
    { count: todayAppts },
    { count: availableBeds },
    { count: totalPatients },
  ] = await Promise.all([
    supabase
      .from('appointments')
      .select('*', { count: 'exact', head: true })
      .gte('scheduled_at', `${today}T00:00:00`)
      .lte('scheduled_at', `${today}T23:59:59`),
    supabase.from('beds').select('*', { count: 'exact', head: true }).eq('status', 'AVAILABLE'),
    supabase.from('patients').select('*', { count: 'exact', head: true }),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Reception Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome, {user.profile.full_name}. Manage patient registrations and appointments.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Today's Appointments" value={todayAppts ?? 0} icon={CalendarDays} note="Scheduled" />
        <StatCard label="Available Beds" value={availableBeds ?? 0} icon={Bed} bg="bg-green-100" color="text-green-700" />
        <StatCard label="Total Patients" value={totalPatients ?? 0} icon={Users} bg="bg-sky-100" color="text-sky-700" />
        <StatCard label="Patient Search" value="Ready" icon={Search} bg="bg-orange-100" color="text-orange-700" note="Phase 3" />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Reception Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ComingSoonCard title="Patient Registration" description="Register new patients and create their medical record number." />
          <ComingSoonCard title="Appointment Scheduling" description="Book, reschedule and cancel patient appointments." />
          <ComingSoonCard title="Admissions" description="Manage patient admissions and bed assignments." />
          <ComingSoonCard title="Bed Availability" description="Live view of bed occupancy across all wards." />
        </div>
      </div>
    </div>
  )
}
