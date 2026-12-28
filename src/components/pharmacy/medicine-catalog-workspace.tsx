'use client'

import { useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  CheckCircle2,
  Filter,
  Loader2,
  PackagePlus,
  PackageSearch,
  Pencil,
  Pill,
  Plus,
  Power,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { StatCard } from '@/components/dashboard/shell'
import { toggleMedicineStatusAction } from '@/lib/pharmacy/actions'
import type { NormalizedCatalogFilters } from '@/lib/pharmacy/queries'
import type {
  ExpiryStatus,
  InventoryBatchWithDetails,
  MedicineWithStockSummary,
  PharmacyInventorySummary,
  PharmacySupplierOption,
  StockTransactionWithDetails,
} from '@/lib/pharmacy/types'
import {
  MEDICINE_CATEGORIES,
  MEDICINE_FORMS,
  PREVIEW_LOW_STOCK_THRESHOLD,
} from '@/lib/pharmacy/utils'
import { AdjustStockModal } from './adjust-stock-modal'
import { InventoryBatchesPanel } from './inventory-batches-panel'
import { MedicineFormModal } from './medicine-form-modal'
import {
  MedicineActiveBadge,
  PrescriptionRequirementBadge,
  StockLevelBadge,
} from './pharmacy-badges'
import { ReceiveStockModal } from './receive-stock-modal'
import { StockTransactionsPanel } from './stock-transactions-panel'

export type WorkspaceTab = 'catalog' | 'batches' | 'transactions'

type MedicineCatalogWorkspaceProps = {
  medicines: MedicineWithStockSummary[]
  allMedicines: MedicineWithStockSummary[]
  batches: InventoryBatchWithDetails[]
  transactions: StockTransactionWithDetails[]
  suppliers: PharmacySupplierOption[]
  summary: PharmacyInventorySummary
  filters: NormalizedCatalogFilters
  initialTab?: WorkspaceTab
  initialAction?: 'receive'
  initialExpiryFilter?: 'all' | ExpiryStatus
}

export function MedicineCatalogWorkspace({
  medicines,
  allMedicines,
  batches,
  transactions,
  suppliers,
  summary,
  filters,
  initialTab = 'catalog',
  initialAction,
  initialExpiryFilter = 'all',
}: MedicineCatalogWorkspaceProps) {
  const router = useRouter()
  const pathname = usePathname()

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab)
  const [searchInput, setSearchInput] = useState(filters.search)
  const [categoryInput, setCategoryInput] = useState(filters.category)
  const [formInput, setFormInput] = useState(filters.form)
  const [activeFilterInput, setActiveFilterInput] = useState(filters.active)
  const [stockFilterInput, setStockFilterInput] = useState(filters.stock)

  const [modalState, setModalState] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    medicine: MedicineWithStockSummary | null
  }>({ open: false, mode: 'create', medicine: null })

  const [receiveModalOpen, setReceiveModalOpen] = useState(
    initialAction === 'receive'
  )
  const [adjustBatchTarget, setAdjustBatchTarget] =
    useState<InventoryBatchWithDetails | null>(null)

  const [confirmToggle, setConfirmToggle] =
    useState<MedicineWithStockSummary | null>(null)
  const [isToggling, startToggleTransition] = useTransition()

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const activeMedicines = allMedicines.filter((m) => m.is_active)

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.category ||
      filters.form ||
      filters.active !== 'all' ||
      filters.stock !== 'all'
  )

  function handleTabChange(nextTab: WorkspaceTab) {
    setActiveTab(nextTab)
    router.replace(`${pathname}?tab=${nextTab}`)
  }

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const params = new URLSearchParams()
    if (searchInput.trim()) params.set('q', searchInput.trim())
    if (categoryInput) params.set('category', categoryInput)
    if (formInput) params.set('form', formInput)
    if (activeFilterInput !== 'all') params.set('active', activeFilterInput)
    if (stockFilterInput !== 'all') params.set('stock', stockFilterInput)

    const qs = params.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname)
  }

  function clearFilters() {
    setSearchInput('')
    setCategoryInput('')
    setFormInput('')
    setActiveFilterInput('all')
    setStockFilterInput('all')
    router.push(pathname)
  }

  function handleMutationSuccess(message: string) {
    setModalState({ open: false, mode: 'create', medicine: null })
    setReceiveModalOpen(false)
    setAdjustBatchTarget(null)
    setFeedback({ type: 'success', message })
    router.refresh()
  }

  function handleConfirmToggleStatus() {
    if (!confirmToggle) return
    const target = confirmToggle
    const nextActive = !target.is_active

    startToggleTransition(async () => {
      const result = await toggleMedicineStatusAction({
        id: target.id,
        is_active: nextActive,
      })

      setConfirmToggle(null)
      if (!result.success) {
        setFeedback({
          type: 'error',
          message:
            result.error ?? 'Unable to update medicine status. Please try again.',
        })
        return
      }

      setFeedback({
        type: 'success',
        message: nextActive
          ? `Reactivated "${target.name}".`
          : `Deactivated "${target.name}". Inactive medicines cannot be prescribed or receive new stock.`,
      })
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      {/* Workspace Header & Primary Action */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-[#0F766E]/10 text-[#0F766E]">
              <PackageSearch className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
                Pharmacy Inventory Workspace
              </h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Manage the hospital medicine catalog, track inventory batches
                &amp; expiry dates (IST), and review the stock transaction ledger.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReceiveModalOpen(true)}
            >
              <PackagePlus className="h-4 w-4" />
              Receive Stock
            </Button>
            <Button
              type="button"
              onClick={() =>
                setModalState({ open: true, mode: 'create', medicine: null })
              }
            >
              <Plus className="h-4 w-4" />
              Add Medicine
            </Button>
          </div>
        </div>

        {/* Workspace Section Tabs */}
        <div
          role="tablist"
          aria-label="Pharmacy inventory sections"
          className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'catalog'}
            onClick={() => handleTabChange('catalog')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold smooth-interaction ${
              activeTab === 'catalog'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <Pill className="h-3.5 w-3.5" aria-hidden="true" />
            Medicine Catalog
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                activeTab === 'catalog'
                  ? 'bg-white/20 text-white'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {summary.total_medicines}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'batches'}
            onClick={() => handleTabChange('batches')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold smooth-interaction ${
              activeTab === 'batches'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
            Inventory Batches
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                activeTab === 'batches'
                  ? 'bg-white/20 text-white'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {summary.total_batches}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'transactions'}
            onClick={() => handleTabChange('transactions')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold smooth-interaction ${
              activeTab === 'transactions'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            Stock Transactions
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                activeTab === 'transactions'
                  ? 'bg-white/20 text-white'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {transactions.length}
            </span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded-md p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB 1: MEDICINE CATALOG (FUNCTIONAL IN PHASE 01B) */}
      {activeTab === 'catalog' && (
        <div role="tabpanel" className="space-y-6">
          {/* KPI Summary Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Medicines"
              value={summary.total_medicines}
              icon={Pill}
              note={`${summary.inactive_medicines} inactive in catalog`}
            />
            <StatCard
              label="Active Medicines"
              value={summary.active_medicines}
              icon={CheckCircle2}
              bg="bg-emerald-100"
              color="text-emerald-700"
              note={`${summary.total_usable_units} usable units in stock`}
            />
            <StatCard
              label="Low Stock"
              value={summary.low_stock_medicines_count}
              icon={AlertTriangle}
              bg="bg-amber-100"
              color="text-amber-700"
              note={`Active items ≤ ${PREVIEW_LOW_STOCK_THRESHOLD} usable units`}
            />
            <StatCard
              label="Out of Stock"
              value={summary.out_of_stock_medicines_count}
              icon={AlertCircle}
              bg="bg-red-100"
              color="text-[#DC2626]"
              note="Active items with 0 usable units"
            />
          </div>

          {/* Search, Filters & Table Card */}
          <div className="premium-card overflow-hidden">
            <div className="border-b border-border p-5">
              <form onSubmit={applyFilters} className="space-y-3">
                <div className="grid gap-3 md:grid-cols-12">
                  {/* Search */}
                  <div className="relative md:col-span-4">
                    <label htmlFor="catalog-search" className="sr-only">
                      Search by medicine name, generic name, or brand
                    </label>
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      id="catalog-search"
                      type="search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      maxLength={100}
                      placeholder="Search name, generic name, or brand..."
                      className="premium-input w-full border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none"
                    />
                  </div>

                  {/* Category */}
                  <div className="md:col-span-2">
                    <label htmlFor="catalog-category" className="sr-only">
                      Filter by category
                    </label>
                    <select
                      id="catalog-category"
                      value={categoryInput}
                      onChange={(e) => setCategoryInput(e.target.value)}
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    >
                      <option value="">All Categories</option>
                      {MEDICINE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Form */}
                  <div className="md:col-span-2">
                    <label htmlFor="catalog-form" className="sr-only">
                      Filter by medicine form
                    </label>
                    <select
                      id="catalog-form"
                      value={formInput}
                      onChange={(e) => setFormInput(e.target.value)}
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    >
                      <option value="">All Forms</option>
                      {MEDICINE_FORMS.map((itemForm) => (
                        <option key={itemForm} value={itemForm}>
                          {itemForm}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Active / Inactive */}
                  <div className="md:col-span-2">
                    <label htmlFor="catalog-active" className="sr-only">
                      Filter by active status
                    </label>
                    <select
                      id="catalog-active"
                      value={activeFilterInput}
                      onChange={(e) =>
                        setActiveFilterInput(
                          e.target.value as NormalizedCatalogFilters['active']
                        )
                      }
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    >
                      <option value="all">All Catalog Status</option>
                      <option value="active">Active Only</option>
                      <option value="inactive">Inactive Only</option>
                    </select>
                  </div>

                  {/* Stock Availability */}
                  <div className="md:col-span-2">
                    <label htmlFor="catalog-stock" className="sr-only">
                      Filter by stock availability
                    </label>
                    <select
                      id="catalog-stock"
                      value={stockFilterInput}
                      onChange={(e) =>
                        setStockFilterInput(
                          e.target.value as NormalizedCatalogFilters['stock']
                        )
                      }
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    >
                      <option value="all">All Stock Levels</option>
                      <option value="IN_STOCK">In Stock</option>
                      <option value="LOW_STOCK">Low Stock</option>
                      <option value="OUT_OF_STOCK">Out of Stock</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" size="sm">
                      <Filter className="h-3.5 w-3.5" />
                      Apply Filters
                    </Button>
                    {hasActiveFilters && (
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
                    Showing <span className="font-semibold text-foreground">{medicines.length}</span>{' '}
                    {medicines.length === 1 ? 'medicine' : 'medicines'} · Expired
                    batches excluded from usable stock
                  </p>
                </div>
              </form>
            </div>

            {/* Empty State */}
            {medicines.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
                  <Pill className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  No medicines found
                </h2>
                <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
                  {hasActiveFilters
                    ? 'No catalog medicines match your current search or filter criteria.'
                    : 'Add your first medicine to start building the pharmacy catalog.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {hasActiveFilters ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={clearFilters}
                    >
                      Clear Filters
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        setModalState({
                          open: true,
                          mode: 'create',
                          medicine: null,
                        })
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add First Medicine
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              /* Responsive Medicine Table */
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-slate-50/90 text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-5 py-3.5 font-semibold">
                        Medicine / Generic / Brand
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Category &amp; Form
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Strength / Unit
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Prescription
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Usable Stock
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Catalog Status
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Stock Availability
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
                    {medicines.map((med) => (
                      <tr
                        key={med.id}
                        className={`align-top transition-colors hover:bg-slate-50/70 ${
                          !med.is_active ? 'bg-slate-50/40' : ''
                        }`}
                      >
                        <td className="px-5 py-4">
                          <p className="font-semibold text-[#0F172A]">
                            {med.name}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {med.generic_name ?? 'No generic specified'}
                            {med.brand ? ` · Brand: ${med.brand}` : ''}
                          </p>
                        </td>

                        <td className="px-4 py-4 text-xs">
                          <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {med.category.replace(/_/g, ' ')}
                          </span>
                          <p className="mt-1 text-muted-foreground">{med.form}</p>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs">
                          <p className="font-medium text-[#0F172A]">
                            {med.strength ?? '—'}
                          </p>
                          <p className="mt-0.5 text-muted-foreground">
                            per {med.unit}
                          </p>
                        </td>

                        <td className="px-4 py-4">
                          <PrescriptionRequirementBadge
                            requiresPrescription={med.requires_prescription}
                          />
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs">
                          <p className="text-sm font-bold tabular-nums text-[#0F172A]">
                            {med.usable_stock}{' '}
                            <span className="text-xs font-normal text-muted-foreground">
                              {med.unit}
                            </span>
                          </p>
                          {med.expired_stock > 0 && (
                            <p className="mt-0.5 text-[11px] text-[#DC2626]">
                              +{med.expired_stock} expired (excluded)
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-4">
                          <MedicineActiveBadge isActive={med.is_active} />
                        </td>

                        <td className="px-4 py-4">
                          <StockLevelBadge status={med.stock_status} />
                        </td>

                        <td className="whitespace-nowrap px-5 py-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setModalState({
                                  open: true,
                                  mode: 'edit',
                                  medicine: med,
                                })
                              }
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>

                            <Button
                              type="button"
                              variant={med.is_active ? 'destructive' : 'outline'}
                              size="sm"
                              onClick={() => setConfirmToggle(med)}
                            >
                              <Power className="h-3.5 w-3.5" />
                              {med.is_active ? 'Deactivate' : 'Activate'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: INVENTORY BATCHES */}
      {activeTab === 'batches' && (
        <InventoryBatchesPanel
          batches={batches}
          medicines={allMedicines}
          suppliers={suppliers}
          summary={summary}
          initialExpiryFilter={initialExpiryFilter}
          onOpenReceiveStock={() => setReceiveModalOpen(true)}
          onSelectAdjustBatch={(batch) => setAdjustBatchTarget(batch)}
        />
      )}

      {/* TAB 3: STOCK TRANSACTIONS LEDGER */}
      {activeTab === 'transactions' && (
        <StockTransactionsPanel
          transactions={transactions}
          medicines={allMedicines}
        />
      )}

      {/* Add / Edit Medicine Modal */}
      {modalState.open && (
        <MedicineFormModal
          key={`${modalState.mode}-${modalState.medicine?.id ?? 'new'}`}
          open={modalState.open}
          mode={modalState.mode}
          initialMedicine={modalState.medicine}
          onClose={() =>
            setModalState({ open: false, mode: 'create', medicine: null })
          }
          onSuccess={handleMutationSuccess}
        />
      )}

      {/* Receive Stock Modal */}
      {receiveModalOpen && (
        <ReceiveStockModal
          open={receiveModalOpen}
          activeMedicines={activeMedicines}
          suppliers={suppliers}
          onClose={() => setReceiveModalOpen(false)}
          onSuccess={handleMutationSuccess}
        />
      )}

      {/* Adjust Stock Modal */}
      {adjustBatchTarget && (
        <AdjustStockModal
          key={adjustBatchTarget.id}
          batch={adjustBatchTarget}
          onClose={() => setAdjustBatchTarget(null)}
          onSuccess={handleMutationSuccess}
        />
      )}

      {/* Activate / Deactivate Confirmation Modal */}
      {confirmToggle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="toggle-confirm-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isToggling) {
              setConfirmToggle(null)
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl animate-enter">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  confirmToggle.is_active
                    ? 'bg-red-100 text-[#DC2626]'
                    : 'bg-[#0F766E]/10 text-[#0F766E]'
                }`}
              >
                <Power className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="toggle-confirm-title"
                  className="text-base font-bold text-[#0F172A]"
                >
                  {confirmToggle.is_active
                    ? 'Deactivate Medicine?'
                    : 'Reactivate Medicine?'}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  {confirmToggle.is_active ? (
                    <>
                      Deactivating{' '}
                      <span className="font-semibold text-foreground">
                        {confirmToggle.name}
                      </span>{' '}
                      will hide it from new doctor prescriptions and block new
                      stock receipts. Existing records remain preserved (no
                      hard deletion).
                    </>
                  ) : (
                    <>
                      Reactivating{' '}
                      <span className="font-semibold text-foreground">
                        {confirmToggle.name}
                      </span>{' '}
                      will make it available again for prescriptions and stock
                      receiving.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isToggling}
                onClick={() => setConfirmToggle(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={confirmToggle.is_active ? 'emergency' : 'default'}
                size="sm"
                disabled={isToggling}
                onClick={handleConfirmToggleStatus}
              >
                {isToggling ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Updating...
                  </>
                ) : confirmToggle.is_active ? (
                  'Confirm Deactivate'
                ) : (
                  'Confirm Activate'
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
