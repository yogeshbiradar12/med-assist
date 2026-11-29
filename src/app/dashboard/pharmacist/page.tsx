import { requirePageAuth } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import {
  PackageSearch,
  Pill,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pharmacist Dashboard' }

// ─── Server-side Pharmacy Data ─────────────────────────

async function getPharmacyStats() {
  const supabase = await createClient()

  // Calculate expiry dates using the hospital's local timezone
  const now = new Date()

  const dateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  const today = dateFormatter.format(now)

  const futureDate = new Date(
    now.getTime() + 30 * 24 * 60 * 60 * 1000
  )

  const expiryLimit = dateFormatter.format(futureDate)

  const [
    prescriptions,
    emergency,
    medicines,
    batches,
  ] = await Promise.all([
    supabase
      .from('prescriptions')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'PENDING'),

    supabase
      .from('emergency_requests')
      .select('*', { count: 'exact', head: true })
      .in('status', ['PENDING', 'ACCEPTED']),

    supabase
      .from('medicines')
      .select('*', { count: 'exact', head: true })
      .eq('is_active', true),

    supabase
      .from('inventory_batches')
      .select('*', { count: 'exact', head: true })
      .gte('expiry_date', today)
      .lte('expiry_date', expiryLimit),
  ])

  const hasQueryError = Boolean(
    prescriptions.error ||
    emergency.error ||
    medicines.error ||
    batches.error
  )

  return {
    pendingPrescriptions: prescriptions.error
      ? null
      : prescriptions.count,

    pendingEmergency: emergency.error
      ? null
      : emergency.count,

    medicineCount: medicines.error
      ? null
      : medicines.count,

    expiringBatches: batches.error
      ? null
      : batches.count,

    hasQueryError,
  }
}

// ─── Pharmacist Dashboard ──────────────────────────────

export default async function PharmacistDashboardPage() {
  const user = await requirePageAuth('/dashboard/pharmacist')

  const {
    pendingPrescriptions,
    pendingEmergency,
    medicineCount,
    expiringBatches,
    hasQueryError,
  } = await getPharmacyStats()

  return (
    <div className="space-y-6">

      {/* Dashboard heading */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          Pharmacy Overview
        </h1>

        <p className="mt-0.5 text-sm text-muted-foreground">
          Welcome, {user.profile.full_name}. Here&apos;s the pharmacy summary.
        </p>
      </div>

      {/* Database query warning */}
      {hasQueryError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
          />

          <div>
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Some pharmacy statistics are unavailable
            </p>

            <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
              Refresh the dashboard or contact support if the issue persists.
            </p>
          </div>
        </div>
      )}

      {/* Pharmacy statistics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

        <StatCard
          label="Pending Prescriptions"
          value={pendingPrescriptions ?? 'Unavailable'}
          icon={Pill}
          note="Awaiting dispensing"
        />

        <StatCard
          label="Emergency Requests"
          value={pendingEmergency ?? 'Unavailable'}
          icon={AlertCircle}
          bg="bg-red-100"
          color="text-[#DC2626]"
          note="Active"
        />

        <StatCard
          label="Active Medicines"
          value={medicineCount ?? 'Unavailable'}
          icon={PackageSearch}
          bg="bg-green-100"
          color="text-green-700"
        />

        <StatCard
          label="Expiring Batches"
          value={expiringBatches ?? 'Unavailable'}
          icon={AlertTriangle}
          bg="bg-orange-100"
          color="text-orange-700"
          note="Within 30 days"
        />

      </div>

      {/* Emergency medicine alert */}
      {pendingEmergency !== null && pendingEmergency > 0 && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 shadow-sm dark:border-red-900 dark:bg-red-950/30"
        >
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]"
          />

          <div>
            <p className="text-sm font-semibold text-red-700 dark:text-red-400">
              {pendingEmergency} active emergency medicine request
              {pendingEmergency !== 1 ? 's' : ''} require attention
            </p>

            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              Supplier coordination will be available when the Emergency
              Medicine module is implemented.
            </p>
          </div>
        </div>
      )}

      {/* Pharmacy modules */}
      <div>
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Pharmacy Modules
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">

          <ComingSoonCard
            title="Medicine Inventory"
            description="Browse stock levels, batch details and expiry dates."
          />

          <ComingSoonCard
            title="Prescription Dispensing"
            description="Process and fulfil pending prescriptions."
          />

          <ComingSoonCard
            title="Emergency Medicine"
            description="Source critical medicines from verified suppliers."
          />

          <ComingSoonCard
            title="Supplier Management"
            description="Manage supplier contacts and catalogue pricing."
          />

          <ComingSoonCard
            title="Low Stock Alerts"
            description="Configure reorder thresholds and receive alerts."
          />

        </div>
      </div>

    </div>
  )
}