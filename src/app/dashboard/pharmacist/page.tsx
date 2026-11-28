import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import { PackageSearch, Pill, AlertCircle, AlertTriangle } from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pharmacist Dashboard' }

export default async function PharmacistDashboardPage() {
  const user = await requirePageAuth('/dashboard/pharmacist')
  const supabase = await createClient()

  const today = new Date().toISOString().split('T')[0]

  const [
    { count: pendingPrescriptions },
    { count: pendingEmergency },
    { count: medicineCount },
    { count: expiringBatches },
  ] = await Promise.all([
    supabase.from('prescriptions').select('*', { count: 'exact', head: true }).eq('status', 'PENDING'),
    supabase.from('emergency_requests').select('*', { count: 'exact', head: true }).in('status', ['PENDING', 'ACCEPTED']),
    supabase.from('medicines').select('*', { count: 'exact', head: true }).eq('is_active', true),
    supabase
      .from('inventory_batches')
      .select('*', { count: 'exact', head: true })
      .lte('expiry_date', new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Pharmacy Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome, {user.profile.full_name}. Here&apos;s the pharmacy summary.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending Prescriptions" value={pendingPrescriptions ?? 0} icon={Pill} note="Awaiting dispensing" />
        <StatCard
          label="Emergency Requests"
          value={pendingEmergency ?? 0}
          icon={AlertCircle}
          bg="bg-red-100"
          color="text-[#DC2626]"
          note="Active"
        />
        <StatCard label="Active Medicines" value={medicineCount ?? 0} icon={PackageSearch} bg="bg-green-100" color="text-green-700" />
        <StatCard
          label="Expiring Batches"
          value={expiringBatches ?? 0}
          icon={AlertTriangle}
          bg="bg-orange-100"
          color="text-orange-700"
          note="Within 30 days"
        />
      </div>

      {pendingEmergency !== null && pendingEmergency > 0 && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-4 flex items-start gap-3">
          <AlertCircle className="h-4 w-4 text-[#DC2626] mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-[#DC2626]">
              {pendingEmergency} active emergency medicine request{pendingEmergency !== 1 ? 's' : ''} require attention
            </p>
            <p className="text-xs text-red-600 mt-0.5">Review and contact suppliers through the Emergency module in Phase 3.</p>
          </div>
        </div>
      )}

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Pharmacy Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ComingSoonCard title="Medicine Inventory" description="Browse stock levels, batch details and expiry dates." />
          <ComingSoonCard title="Prescription Dispensing" description="Process and fulfil pending prescriptions." />
          <ComingSoonCard title="Emergency Medicine" description="Source critical medicines from verified suppliers." />
          <ComingSoonCard title="Supplier Management" description="Manage supplier contacts and catalogue pricing." />
          <ComingSoonCard title="Low Stock Alerts" description="Configure reorder thresholds and receive alerts." />
        </div>
      </div>
    </div>
  )
}
