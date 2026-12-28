import Link from 'next/link'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  PackageSearch,
  Pill,
  ShieldAlert,
  Siren,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPharmacistDashboardData } from '@/lib/pharmacy/queries'
import {
  formatPharmacyISTDate,
  formatPharmacyISTDateTime,
  PREVIEW_LOW_STOCK_THRESHOLD,
} from '@/lib/pharmacy/utils'
import { StatCard } from '@/components/dashboard/shell'
import { PharmacistInboxPanel } from '@/components/pharmacy/pharmacist-inbox-panel'
import {
  PreviewModeBanner,
  StockTransactionTypeBadge,
} from '@/components/pharmacy/pharmacy-badges'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pharmacist Dashboard' }

export default async function PharmacistDashboardPage() {
  const user = await requirePageAuth('/dashboard/pharmacist')
  const data = await getPharmacistDashboardData()

  return (
    <div className="space-y-6 animate-enter">
      {/* Dashboard Heading */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          Pharmacy Overview
        </h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Welcome, {user.profile.full_name}. Monitor incoming prescriptions,
          stock alerts, and pharmacy activity.
        </p>
      </div>

      {/* ─── MOCK PREVIEW MODE VIEW ───────────────────────────────────────── */}
      {data.mode === 'mock' && (
        <>
          <PreviewModeBanner />

          {/* Interactive & Dynamic Summary KPIs */}
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Total Medicines"
                value={data.summary.total_medicines}
                icon={Pill}
                note={`${data.summary.inactive_medicines} inactive in catalog`}
                href="/dashboard/pharmacist/inventory?tab=catalog"
              />
              <StatCard
                label="Active Medicines"
                value={data.summary.active_medicines}
                icon={CheckCircle2}
                bg="bg-emerald-100"
                color="text-emerald-700"
                note={`${data.summary.total_usable_units} usable units`}
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active"
              />
              <StatCard
                label="Low-Stock Medicines"
                value={data.summary.low_stock_medicines_count}
                icon={AlertTriangle}
                bg="bg-amber-100"
                color="text-amber-700"
                note={`Active items ≤ ${PREVIEW_LOW_STOCK_THRESHOLD} usable units`}
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active&stock=LOW_STOCK"
              />
              <StatCard
                label="Out-of-Stock Medicines"
                value={data.summary.out_of_stock_medicines_count}
                icon={AlertCircle}
                bg="bg-red-100"
                color="text-[#DC2626]"
                note="Active items with 0 usable units"
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active&stock=OUT_OF_STOCK"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Pending Prescriptions"
                value={data.dispensingSummary.pending_prescriptions}
                icon={ClipboardCheck}
                bg="bg-teal-100"
                color="text-[#0F766E]"
                note={
                  data.dispensingSummary.shortage_prescriptions_count > 0
                    ? `${data.dispensingSummary.shortage_prescriptions_count} with stock shortage`
                    : `${data.dispensingSummary.ready_to_dispense_count} ready to dispense`
                }
                href="/dashboard/pharmacist/dispensing?status=PENDING"
              />
              <StatCard
                label="Unresolved Emergency"
                value={data.emergencySummary.active_unresolved_count}
                icon={Siren}
                bg="bg-red-100"
                color="text-[#DC2626]"
                note={
                  data.emergencySummary.nearby_pickup_active_count > 0
                    ? `${data.emergencySummary.nearby_pickup_active_count} nearby pickup · ${data.emergencySummary.critical_active_count} critical`
                    : `${data.emergencySummary.critical_active_count} critical priority`
                }
                href="/dashboard/pharmacist/emergency"
              />
              <StatCard
                label="Active Suppliers"
                value={data.supplierSummary.active_suppliers}
                icon={Building2}
                bg="bg-indigo-100"
                color="text-indigo-700"
                note={`${data.supplierSummary.total_active_listings} active listings`}
                href="/dashboard/pharmacist/suppliers?active=active"
              />
              <StatCard
                label="Expiring / Expired Batches"
                value={`${data.summary.expiring_soon_batches_count} / ${data.summary.expired_batches_count}`}
                icon={Clock}
                bg="bg-orange-100"
                color="text-orange-700"
                note={`${data.summary.total_batches} total tracked batches`}
                href="/dashboard/pharmacist/inventory?tab=batches&expiry=EXPIRING_SOON"
              />
            </div>

            {/* Emergency & Prescription Shortage Alerts */}
            <div className="grid gap-3 md:grid-cols-2">
              {data.emergencySummary.active_unresolved_count > 0 && (
                <Link
                  href="/dashboard/pharmacist/emergency"
                  className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50/80 p-4 smooth-interaction hover:border-red-300"
                >
                  <div className="flex items-start gap-3">
                    <Siren
                      aria-hidden="true"
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]"
                    />
                    <div>
                      <p className="text-sm font-semibold text-red-950">
                        {data.emergencySummary.active_unresolved_count} active
                        emergency{' '}
                        {data.emergencySummary.active_unresolved_count === 1
                          ? 'request requires'
                          : 'requests require'}{' '}
                        attention
                        {data.emergencySummary.unresolved_hopping_count > 0
                          ? ` (${data.emergencySummary.unresolved_hopping_count} exhausted store search)`
                          : ''}
                      </p>
                      <p className="mt-0.5 text-xs text-red-800">
                        Open Emergency Medicine Finder to monitor nearest-store
                        hopping timelines, expand search radius, or receive
                        hospital procurement stock.
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                    aria-hidden="true"
                  />
                </Link>
              )}

              {data.dispensingSummary.shortage_prescriptions_count > 0 && (
                <Link
                  href="/dashboard/pharmacist/dispensing?status=PENDING"
                  className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 smooth-interaction hover:border-amber-300"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle
                      aria-hidden="true"
                      className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
                    />
                    <div>
                      <p className="text-sm font-semibold text-amber-950">
                        {data.dispensingSummary.shortage_prescriptions_count}{' '}
                        pending{' '}
                        {data.dispensingSummary.shortage_prescriptions_count ===
                        1
                          ? 'prescription has'
                          : 'prescriptions have'}{' '}
                        a stock shortage
                      </p>
                      <p className="mt-0.5 text-xs text-amber-800">
                        Review verified generic alternatives or escalate to EMF.
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                </Link>
              )}
            </div>
          </div>

          {/* Incoming Prescriptions Inbox & Prescription Notifications */}
          <PharmacistInboxPanel
            incomingPrescriptions={data.incomingPrescriptions}
            notifications={data.notifications}
          />

          {/* Actionable Inventory Alerts */}
          <section
            aria-labelledby="inventory-alerts-heading"
            className="space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2
                id="inventory-alerts-heading"
                className="text-sm font-semibold text-foreground"
              >
                Inventory Alerts
              </h2>
              <span className="text-xs text-muted-foreground">
                IST expiry checks · Preview low-stock threshold ≤{' '}
                {PREVIEW_LOW_STOCK_THRESHOLD} units
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <Link
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active&stock=OUT_OF_STOCK"
                className={`flex items-start justify-between gap-3 rounded-xl border p-4 smooth-interaction ${
                  data.alerts.outOfStockMedicines.length > 0
                    ? 'border-red-200 bg-red-50/70 hover:border-red-300'
                    : 'border-border bg-card hover:border-primary/30'
                }`}
              >
                <div className="flex items-start gap-3">
                  <AlertCircle
                    aria-hidden="true"
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      data.alerts.outOfStockMedicines.length > 0
                        ? 'text-[#DC2626]'
                        : 'text-emerald-600'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {data.alerts.outOfStockMedicines.length > 0
                        ? `${data.alerts.outOfStockMedicines.length} active ${
                            data.alerts.outOfStockMedicines.length === 1
                              ? 'medicine has'
                              : 'medicines have'
                          } no usable stock`
                        : 'No active medicines out of stock'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {data.alerts.outOfStockMedicines.length > 0
                        ? data.alerts.outOfStockMedicines
                            .slice(0, 3)
                            .map((m) => m.name)
                            .join(', ')
                        : 'All active catalog items have usable inventory.'}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active&stock=LOW_STOCK"
                className={`flex items-start justify-between gap-3 rounded-xl border p-4 smooth-interaction ${
                  data.alerts.lowStockMedicines.length > 0
                    ? 'border-amber-200 bg-amber-50/70 hover:border-amber-300'
                    : 'border-border bg-card hover:border-primary/30'
                }`}
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    aria-hidden="true"
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      data.alerts.lowStockMedicines.length > 0
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {data.alerts.lowStockMedicines.length > 0
                        ? `${data.alerts.lowStockMedicines.length} active ${
                            data.alerts.lowStockMedicines.length === 1
                              ? 'medicine is'
                              : 'medicines are'
                          } running low`
                        : 'No low-stock active medicines'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {data.alerts.lowStockMedicines.length > 0
                        ? data.alerts.lowStockMedicines
                            .slice(0, 3)
                            .map((m) => `${m.name} (${m.usable_stock} ${m.unit})`)
                            .join(', ')
                        : `All stocked items exceed ${PREVIEW_LOW_STOCK_THRESHOLD} usable units.`}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/dashboard/pharmacist/inventory?tab=batches&expiry=EXPIRING_SOON"
                className={`flex items-start justify-between gap-3 rounded-xl border p-4 smooth-interaction ${
                  data.alerts.expiringSoonBatches.length > 0
                    ? 'border-orange-200 bg-orange-50/70 hover:border-orange-300'
                    : 'border-border bg-card hover:border-primary/30'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Clock
                    aria-hidden="true"
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      data.alerts.expiringSoonBatches.length > 0
                        ? 'text-orange-600'
                        : 'text-emerald-600'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {data.alerts.expiringSoonBatches.length > 0
                        ? `${data.alerts.expiringSoonBatches.length} ${
                            data.alerts.expiringSoonBatches.length === 1
                              ? 'batch expires'
                              : 'batches expire'
                          } within 30 days (IST)`
                        : 'No batches expiring within 30 days'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {data.alerts.expiringSoonBatches.length > 0
                        ? data.alerts.expiringSoonBatches
                            .slice(0, 2)
                            .map(
                              (b) =>
                                `${b.medicine_name} (${b.batch_number} · ${formatPharmacyISTDate(b.expiry_date)})`
                            )
                            .join(', ')
                        : 'All stocked batches have more than 30 days shelf life.'}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/dashboard/pharmacist/inventory?tab=batches&expiry=EXPIRED"
                className={`flex items-start justify-between gap-3 rounded-xl border p-4 smooth-interaction ${
                  data.alerts.expiredBatches.length > 0
                    ? 'border-red-200 bg-red-50/70 hover:border-red-300'
                    : 'border-border bg-card hover:border-primary/30'
                }`}
              >
                <div className="flex items-start gap-3">
                  <ShieldAlert
                    aria-hidden="true"
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      data.alerts.expiredBatches.length > 0
                        ? 'text-[#DC2626]'
                        : 'text-emerald-600'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {data.alerts.expiredBatches.length > 0
                        ? `${data.alerts.expiredBatches.length} expired ${
                            data.alerts.expiredBatches.length === 1
                              ? 'batch has'
                              : 'batches have'
                          } remaining stock`
                        : 'No expired batches with remaining stock'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {data.alerts.expiredBatches.length > 0
                        ? data.alerts.expiredBatches
                            .slice(0, 2)
                            .map(
                              (b) =>
                                `${b.medicine_name} (${b.batch_number} · ${b.quantity} ${b.medicine_unit})`
                            )
                            .join(', ')
                        : 'All expired inventory has been written off.'}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </section>

          {/* Recent Stock Activity (Latest 5 Transactions) */}
          <section
            aria-labelledby="recent-activity-heading"
            className="premium-card overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
              <div>
                <h2
                  id="recent-activity-heading"
                  className="text-sm font-semibold text-[#0F172A]"
                >
                  Recent Stock Activity
                </h2>
                <p className="text-xs text-muted-foreground">
                  Latest 5 stock movements from your isolated pharmacy ledger.
                </p>
              </div>
              <Link
                href="/dashboard/pharmacist/inventory?tab=transactions"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
              >
                View Complete Ledger
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {data.recentTransactions.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-muted-foreground">
                No stock transactions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-slate-50/90 text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-semibold">
                        Medicine
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Type
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Signed Qty
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 text-right font-semibold"
                      >
                        Timestamp (IST)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.recentTransactions.map((txn) => {
                      const isPositive = txn.quantity > 0
                      return (
                        <tr key={txn.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3">
                            <p className="text-xs font-semibold text-[#0F172A]">
                              {txn.medicine_name}
                            </p>
                            {txn.batch_number && (
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {txn.batch_number}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <StockTransactionTypeBadge
                              type={txn.transaction_type}
                            />
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs font-bold tabular-nums">
                            <span
                              className={
                                isPositive
                                  ? 'text-emerald-700'
                                  : 'text-[#DC2626]'
                              }
                            >
                              {isPositive ? `+${txn.quantity}` : txn.quantity}{' '}
                              <span className="font-normal text-muted-foreground">
                                {txn.medicine_unit}
                              </span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-muted-foreground">
                            {formatPharmacyISTDateTime(txn.transacted_at)} IST
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* ─── LIVE / NON-MOCK MODE VIEW (FAIL-CLOSED, NO MOCK FALLBACK) ────── */}
      {data.mode === 'live' && (
        <>
          {data.stats.hasQueryError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
              />
              <div>
                <p className="text-sm font-semibold text-amber-800">
                  Some pharmacy statistics are unavailable
                </p>
                <p className="mt-1 text-xs text-amber-700">
                  Refresh the dashboard or contact support if the issue
                  persists.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Total Medicines"
                value={data.summary?.total_medicines ?? 'Unavailable'}
                icon={Pill}
                note={
                  data.summary
                    ? `${data.summary.inactive_medicines} inactive in catalog`
                    : 'Live catalog'
                }
                href="/dashboard/pharmacist/inventory?tab=catalog"
              />
              <StatCard
                label="Active Medicines"
                value={data.stats.medicineCount ?? 'Unavailable'}
                icon={PackageSearch}
                bg="bg-emerald-100"
                color="text-emerald-700"
                note={
                  data.summary
                    ? `${data.summary.total_usable_units} usable units`
                    : 'Live catalog count'
                }
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active"
              />
              <StatCard
                label="Low-Stock Medicines"
                value={data.summary?.low_stock_medicines_count ?? 'Unavailable'}
                icon={AlertTriangle}
                bg="bg-amber-100"
                color="text-amber-700"
                note="Active items at or below reorder level"
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active&stock=LOW_STOCK"
              />
              <StatCard
                label="Out-of-Stock Medicines"
                value={data.summary?.out_of_stock_medicines_count ?? 'Unavailable'}
                icon={AlertCircle}
                bg="bg-red-100"
                color="text-[#DC2626]"
                note="Active items with 0 usable units"
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active&stock=OUT_OF_STOCK"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Pending Prescriptions"
                value={data.stats.pendingPrescriptions ?? 'Unavailable'}
                icon={ClipboardCheck}
                bg="bg-teal-100"
                color="text-[#0F766E]"
                note="Live DB count"
                href="/dashboard/pharmacist/dispensing?status=PENDING"
              />
              <StatCard
                label="Emergency Requests"
                value={data.stats.pendingEmergency ?? 'Unavailable'}
                icon={Siren}
                bg="bg-red-100"
                color="text-[#DC2626]"
                note="Live DB count"
                href="/dashboard/pharmacist/emergency"
              />
              <StatCard
                label="Active Suppliers"
                value={data.supplierSummary?.active_suppliers ?? 'Unavailable'}
                icon={Building2}
                bg="bg-indigo-100"
                color="text-indigo-700"
                note={
                  data.supplierSummary
                    ? `${data.supplierSummary.total_active_listings} active listings`
                    : 'Live supplier directory'
                }
                href="/dashboard/pharmacist/suppliers?active=active"
              />
              <StatCard
                label="Expiring / Expired Batches"
                value={
                  data.summary
                    ? `${data.summary.expiring_soon_batches_count} / ${data.summary.expired_batches_count}`
                    : (data.stats.expiringBatches ?? 'Unavailable')
                }
                icon={Clock}
                bg="bg-orange-100"
                color="text-orange-700"
                note="Within 30 days / expired (IST)"
                href="/dashboard/pharmacist/inventory?tab=batches&expiry=EXPIRING_SOON"
              />
            </div>
          </div>

          {/* Live Incoming Prescriptions Inbox & Notifications */}
          <PharmacistInboxPanel
            incomingPrescriptions={data.incomingPrescriptions}
            notifications={data.notifications}
          />

          {/* Live Inventory Alerts */}
          <section
            aria-labelledby="live-inventory-alerts-heading"
            className="space-y-3"
          >
            <h2
              id="live-inventory-alerts-heading"
              className="text-sm font-semibold text-foreground"
            >
              Live Inventory Alerts
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              <Link
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active&stock=OUT_OF_STOCK"
                className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 smooth-interaction hover:border-primary/30"
              >
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {data.alerts.outOfStockMedicines.length} active out-of-stock
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {data.alerts.outOfStockMedicines.length > 0
                      ? data.alerts.outOfStockMedicines
                          .slice(0, 3)
                          .map((m) => m.name)
                          .join(', ')
                      : 'All active catalog items have usable inventory.'}
                  </p>
                </div>
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link
                href="/dashboard/pharmacist/inventory?tab=catalog&active=active&stock=LOW_STOCK"
                className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 smooth-interaction hover:border-primary/30"
              >
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {data.alerts.lowStockMedicines.length} active low-stock
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {data.alerts.lowStockMedicines.length > 0
                      ? data.alerts.lowStockMedicines
                          .slice(0, 3)
                          .map((m) => `${m.name} (${m.usable_stock} ${m.unit})`)
                          .join(', ')
                      : 'No active medicines below reorder threshold.'}
                  </p>
                </div>
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link
                href="/dashboard/pharmacist/inventory?tab=batches&expiry=EXPIRING_SOON"
                className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 smooth-interaction hover:border-primary/30"
              >
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {data.alerts.expiringSoonBatches.length} expiring within 30 days (IST)
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {data.alerts.expiringSoonBatches.length > 0
                      ? data.alerts.expiringSoonBatches
                          .slice(0, 2)
                          .map((b) => `${b.medicine_name} (${b.batch_number})`)
                          .join(', ')
                      : 'No stocked batches expiring soon.'}
                  </p>
                </div>
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link
                href="/dashboard/pharmacist/inventory?tab=batches&expiry=EXPIRED"
                className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 smooth-interaction hover:border-primary/30"
              >
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {data.alerts.expiredBatches.length} expired with remaining stock
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {data.alerts.expiredBatches.length > 0
                      ? data.alerts.expiredBatches
                          .slice(0, 2)
                          .map((b) => `${b.medicine_name} (${b.batch_number})`)
                          .join(', ')
                      : 'All expired stock has been written off.'}
                  </p>
                </div>
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* Live Recent Stock Activity */}
          <section
            aria-labelledby="live-recent-activity-heading"
            className="premium-card overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
              <div>
                <h2
                  id="live-recent-activity-heading"
                  className="text-sm font-semibold text-[#0F172A]"
                >
                  Recent Stock Activity
                </h2>
                <p className="text-xs text-muted-foreground">
                  Latest 5 stock movements from the live pharmacy ledger.
                </p>
              </div>
              <Link
                href="/dashboard/pharmacist/inventory?tab=transactions"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
              >
                View Complete Ledger
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            {data.recentTransactions.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-muted-foreground">
                No stock transactions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-slate-50/90 text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-semibold">Medicine</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Type</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Signed Qty</th>
                      <th scope="col" className="px-5 py-3 text-right font-semibold">Timestamp (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.recentTransactions.map((txn) => (
                      <tr key={txn.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3 text-xs font-semibold text-[#0F172A]">
                          {txn.medicine_name}
                          {txn.batch_number && (
                            <span className="block font-mono text-[11px] font-normal text-muted-foreground">
                              {txn.batch_number}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StockTransactionTypeBadge type={txn.transaction_type} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-bold tabular-nums">
                          <span className={txn.quantity > 0 ? 'text-emerald-700' : 'text-[#DC2626]'}>
                            {txn.quantity > 0 ? `+${txn.quantity}` : txn.quantity} {txn.medicine_unit}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-muted-foreground">
                          {formatPharmacyISTDateTime(txn.transacted_at)} IST
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div
            role="status"
            className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700"
          >
            <p className="font-semibold text-[#0F172A]">
              Live Inventory, Supplier &amp; Dispensing RPCs Active · Live EMF Hopping Pending Migration 032
            </p>
            <p className="mt-1">
              Medicine catalog, inventory batches, stock ledger, supplier
              management, incoming prescriptions, packing, and FEFO dispensing
              are connected to live Supabase RPCs.
            </p>
          </div>
        </>
      )}
    </div>
  )
}
