'use client'

import { useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  CheckCircle2,
  PackagePlus,
  RotateCcw,
  Search,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { StatCard } from '@/components/dashboard/shell'
import type {
  ExpiryStatus,
  InventoryBatchWithDetails,
  MedicineWithStockSummary,
  PharmacyInventorySummary,
  PharmacySupplierOption,
} from '@/lib/pharmacy/types'
import {
  formatINRCurrency,
  formatPharmacyISTDate,
} from '@/lib/pharmacy/utils'
import { ExpiryStatusBadge } from './pharmacy-badges'

type InventoryBatchesPanelProps = {
  batches: InventoryBatchWithDetails[]
  medicines: MedicineWithStockSummary[]
  suppliers: PharmacySupplierOption[]
  summary: PharmacyInventorySummary
  initialExpiryFilter?: 'all' | ExpiryStatus
  onOpenReceiveStock: () => void
  onSelectAdjustBatch: (batch: InventoryBatchWithDetails) => void
}

export function InventoryBatchesPanel({
  batches,
  medicines,
  suppliers,
  summary,
  initialExpiryFilter = 'all',
  onOpenReceiveStock,
  onSelectAdjustBatch,
}: InventoryBatchesPanelProps) {
  const [search, setSearch] = useState('')
  const [medicineId, setMedicineId] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [expiryStatus, setExpiryStatus] = useState<'all' | ExpiryStatus>(
    initialExpiryFilter
  )
  const [stockAvailability, setStockAvailability] = useState<
    'all' | 'in_stock' | 'empty'
  >('all')

  const hasFilters = Boolean(
    search.trim() ||
      medicineId ||
      supplierId ||
      expiryStatus !== 'all' ||
      stockAvailability !== 'all'
  )

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase()
    return batches.filter((batch) => {
      if (medicineId && batch.medicine_id !== medicineId) return false
      if (supplierId && batch.supplier_id !== supplierId) return false
      if (expiryStatus !== 'all' && batch.expiry_status !== expiryStatus) {
        return false
      }
      if (stockAvailability === 'in_stock' && batch.quantity <= 0) return false
      if (stockAvailability === 'empty' && batch.quantity > 0) return false

      if (q) {
        const haystack = [
          batch.batch_number,
          batch.medicine_name,
          batch.medicine_generic_name ?? '',
          batch.supplier_name ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [batches, search, medicineId, supplierId, expiryStatus, stockAvailability])

  function clearFilters() {
    setSearch('')
    setMedicineId('')
    setSupplierId('')
    setExpiryStatus('all')
    setStockAvailability('all')
  }

  return (
    <div role="tabpanel" className="space-y-6">
      {/* Batch KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Batches"
          value={summary.total_batches}
          icon={Boxes}
          note="Tracked inventory lots"
        />
        <StatCard
          label="Usable Stock"
          value={summary.total_usable_units}
          icon={CheckCircle2}
          bg="bg-emerald-100"
          color="text-emerald-700"
          note="Non-expired units only"
        />
        <StatCard
          label="Expiring Soon"
          value={summary.expiring_soon_batches_count}
          icon={AlertTriangle}
          bg="bg-amber-100"
          color="text-amber-700"
          note="Within 30 days (IST)"
        />
        <StatCard
          label="Expired Batches"
          value={summary.expired_batches_count}
          icon={AlertCircle}
          bg="bg-red-100"
          color="text-[#DC2626]"
          note={`${summary.total_expired_units} units excluded from usable stock`}
        />
      </div>

      {/* Filters & Batches Table */}
      <div className="premium-card overflow-hidden">
        <div className="border-b border-border p-5 space-y-3">
          <div className="grid gap-3 md:grid-cols-12">
            {/* Search */}
            <div className="relative md:col-span-4">
              <label htmlFor="batch-search" className="sr-only">
                Search by batch number, medicine, or supplier
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="batch-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                maxLength={100}
                placeholder="Search batch number, medicine, or supplier..."
                className="premium-input w-full border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none"
              />
            </div>

            {/* Medicine */}
            <div className="md:col-span-2">
              <label htmlFor="batch-medicine" className="sr-only">
                Filter by medicine
              </label>
              <select
                id="batch-medicine"
                value={medicineId}
                onChange={(e) => setMedicineId(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="">All Medicines</option>
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Supplier */}
            <div className="md:col-span-2">
              <label htmlFor="batch-supplier" className="sr-only">
                Filter by supplier
              </label>
              <select
                id="batch-supplier"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Expiry Status */}
            <div className="md:col-span-2">
              <label htmlFor="batch-expiry" className="sr-only">
                Filter by expiry status
              </label>
              <select
                id="batch-expiry"
                value={expiryStatus}
                onChange={(e) =>
                  setExpiryStatus(e.target.value as 'all' | ExpiryStatus)
                }
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="all">All Expiry States</option>
                <option value="HEALTHY">Valid (&gt; 30 days)</option>
                <option value="EXPIRING_SOON">Expiring Soon (≤ 30d)</option>
                <option value="EXPIRED">Expired</option>
              </select>
            </div>

            {/* Stock Availability */}
            <div className="md:col-span-2">
              <label htmlFor="batch-stock" className="sr-only">
                Filter by stock availability
              </label>
              <select
                id="batch-stock"
                value={stockAvailability}
                onChange={(e) =>
                  setStockAvailability(
                    e.target.value as 'all' | 'in_stock' | 'empty'
                  )
                }
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="all">All Quantities</option>
                <option value="in_stock">In Stock (&gt; 0)</option>
                <option value="empty">Empty (0)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={onOpenReceiveStock}>
                <PackagePlus className="h-3.5 w-3.5" />
                Receive Stock
              </Button>
              {hasFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearFilters}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Filters
                </Button>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              Showing{' '}
              <span className="font-semibold text-foreground">
                {filteredBatches.length}
              </span>{' '}
              of {batches.length} batches · Sorted earliest expiry first (FEFO)
            </p>
          </div>
        </div>

        {/* Empty State */}
        {filteredBatches.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Boxes className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              No inventory batches found
            </h2>
            <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'No batches match your current search or filter criteria.'
                : 'Receive incoming stock to start tracking batch expiry and quantities.'}
            </p>
            <div className="mt-4">
              {hasFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearFilters}
                >
                  Clear Filters
                </Button>
              ) : (
                <Button type="button" size="sm" onClick={onOpenReceiveStock}>
                  <PackagePlus className="h-3.5 w-3.5" />
                  Receive First Batch
                </Button>
              )}
            </div>
          </div>
        ) : (
          /* Responsive Batches Table */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50/90 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Medicine &amp; Strength
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Batch Number
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Available Qty
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Cost / Selling
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Mfg / Expiry (IST)
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Supplier &amp; Received
                  </th>
                  <th scope="col" className="px-4 py-3.5 font-semibold">
                    Expiry Status
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 text-right font-semibold"
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredBatches.map((batch) => (
                  <tr
                    key={batch.id}
                    className={`align-top transition-colors hover:bg-slate-50/70 ${
                      batch.expiry_status === 'EXPIRED'
                        ? 'bg-red-50/30'
                        : batch.expiry_status === 'EXPIRING_SOON'
                          ? 'bg-amber-50/20'
                          : ''
                    }`}
                  >
                    <td className="px-5 py-4">
                      <p className="font-semibold text-[#0F172A]">
                        {batch.medicine_name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {batch.medicine_strength ?? '—'} · {batch.medicine_form}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 font-mono text-xs font-semibold text-[#0F172A]">
                      {batch.batch_number}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-xs">
                      <p className="text-sm font-bold tabular-nums text-[#0F172A]">
                        {batch.quantity}{' '}
                        <span className="text-xs font-normal text-muted-foreground">
                          {batch.medicine_unit}
                        </span>
                      </p>
                      {batch.expiry_status === 'EXPIRED' && batch.quantity > 0 && (
                        <p className="mt-0.5 text-[11px] font-medium text-[#DC2626]">
                          Excluded from usable
                        </p>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-xs tabular-nums">
                      <p className="text-muted-foreground">
                        Cost:{' '}
                        <span className="font-medium text-foreground">
                          {formatINRCurrency(batch.unit_cost)}
                        </span>
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        Sell:{' '}
                        <span className="font-semibold text-[#0F766E]">
                          {formatINRCurrency(batch.selling_price)}
                        </span>
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-xs">
                      <p className="text-muted-foreground">
                        Mfg:{' '}
                        {batch.manufacture_date
                          ? formatPharmacyISTDate(batch.manufacture_date)
                          : '—'}
                      </p>
                      <p className="mt-0.5 font-semibold text-[#0F172A]">
                        Exp: {formatPharmacyISTDate(batch.expiry_date)}
                      </p>
                    </td>

                    <td className="px-4 py-4 text-xs">
                      <p className="font-medium text-[#0F172A]">
                        {batch.supplier_name ?? 'Unspecified'}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        Rcvd: {formatPharmacyISTDate(batch.received_at)}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      <ExpiryStatusBadge
                        status={batch.expiry_status}
                        daysUntilExpiry={batch.days_until_expiry}
                      />
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onSelectAdjustBatch(batch)}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        Adjust Stock
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
