import Link from 'next/link'
import { requirePageAuth } from '@/lib/auth/authorization'
import { getWardAndBedDashboardStats } from '@/lib/wards/queries'
import { StatCard, ComingSoonCard } from '@/components/dashboard/shell'
import { Heart, Bed, Activity, ArrowRight } from 'lucide-react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nurse Dashboard' }

export default async function NurseDashboardPage() {
  const user = await requirePageAuth('/dashboard/nurse')
  const wardStats = await getWardAndBedDashboardStats()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Nursing Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Welcome, {user.profile.full_name}. Here&apos;s the current ward status.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Admitted Patients"
          value={wardStats.activeAdmissions}
          icon={Heart}
          bg="bg-rose-100"
          color="text-rose-700"
          note={`Across ${wardStats.activeWards} active wards`}
        />
        <StatCard
          label="Available Beds"
          value={wardStats.availableBeds}
          icon={Bed}
          bg="bg-green-100"
          color="text-green-700"
          note={`of ${wardStats.totalBeds} configured beds`}
        />
        <StatCard
          label="Occupied Beds"
          value={`${wardStats.occupiedBeds} (${wardStats.occupancyPercentage}%)`}
          icon={Bed}
          bg="bg-orange-100"
          color="text-orange-700"
          note={`${wardStats.reservedBeds} reserved · ${wardStats.maintenanceBeds} maintenance`}
        />
        <StatCard label="Vitals Due" value="—" icon={Activity} bg="bg-sky-100" color="text-sky-700" note="Phase 3" />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">Nursing Modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="premium-card flex min-h-[200px] flex-col justify-between p-6">
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
                <Heart className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold tracking-tight text-card-foreground">
                Assigned Patients
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                View currently admitted patients in your assigned department with bed details.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/nurse/patients"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                View Admitted Patients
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
                Ward &amp; Bed Map
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Monitor ward occupancy and update operational bed readiness across wards.
              </p>
            </div>
            <div className="mt-4">
              <Link
                href="/dashboard/nurse/wards"
                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                Open Ward Board
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
          <ComingSoonCard title="Vitals Recording" description="Enter and track patient vitals with normal/critical alerts." />
          <ComingSoonCard title="Nursing Notes" description="Document care observations and handover notes." />
          <ComingSoonCard title="Care Tasks" description="Manage and check off patient care tasks by shift." />
        </div>
      </div>
    </div>
  )
}
