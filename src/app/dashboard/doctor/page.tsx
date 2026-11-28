import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import { CalendarDays, Heart, Stethoscope, Pill, FlaskConical } from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Doctor Dashboard' }

export default async function DoctorDashboardPage() {
  const user = await requirePageAuth('/dashboard/doctor')
  const supabase = await createClient()

  const today = new Date().toISOString().split('T')[0]

  const [
    { count: todayAppts },
    { count: openEncounters },
    { count: pendingPrescriptions },
    { count: pendingLabOrders },
  ] = await Promise.all([
    supabase
      .from('appointments')
      .select('*', { count: 'exact', head: true })
      .eq('doctor_id', user.id)
      .gte('scheduled_at', `${today}T00:00:00`)
      .lte('scheduled_at', `${today}T23:59:59`),
    supabase
      .from('encounters')
      .select('*', { count: 'exact', head: true })
      .eq('doctor_id', user.id)
      .eq('status', 'OPEN'),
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Clinical Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Good day, Dr. {user.profile.full_name.split(' ')[0]}. Here&apos;s your clinical summary.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Today's Appointments" value={todayAppts ?? 0} icon={CalendarDays} note="Scheduled for today" />
        <StatCard label="Open Encounters" value={openEncounters ?? 0} icon={Stethoscope} bg="bg-sky-100" color="text-sky-700" />
        <StatCard label="Pending Prescriptions" value={pendingPrescriptions ?? 0} icon={Pill} bg="bg-green-100" color="text-green-700" />
        <StatCard label="Pending Lab Orders" value={pendingLabOrders ?? 0} icon={FlaskConical} bg="bg-blue-100" color="text-blue-700" />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Clinical Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ComingSoonCard title="Appointment Schedule" description="View and manage today's and upcoming appointments." />
          <ComingSoonCard title="Patient Encounters" description="Start and complete clinical encounters with SOAP notes." />
          <ComingSoonCard title="Prescriptions" description="Write and review prescriptions for your patients." />
          <ComingSoonCard title="Lab Orders" description="Order and review diagnostic laboratory tests." />
          <ComingSoonCard title="My Patients" description="View your assigned patient list and medical histories." />
        </div>
      </div>
    </div>
  )
}
