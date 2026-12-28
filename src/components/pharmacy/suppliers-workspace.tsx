'use client'

import { useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Filter,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Pill,
  Plus,
  Power,
  RotateCcw,
  Search,
  Star,
  Users,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { StatCard } from '@/components/dashboard/shell'
import {
  createSupplierAction,
  createSupplierListingAction,
  toggleSupplierListingStatusAction,
  toggleSupplierStatusAction,
  updateSupplierAction,
  updateSupplierListingAction,
} from '@/lib/pharmacy/actions'
import type {
  SupplierAvailabilityStatus,
  SupplierMedicineListing,
  SupplierSummary,
  SupplierWithCatalog,
} from '@/lib/pharmacy/emf-types'
import type { MedicineWithStockSummary } from '@/lib/pharmacy/types'
import {
  formatINRCurrency,
  formatPharmacyISTDateTime,
} from '@/lib/pharmacy/utils'
import { AvailabilityStatusBadge } from './emf-badges'
import { MedicineActiveBadge } from './pharmacy-badges'

type SuppliersWorkspaceProps = {
  suppliers: SupplierWithCatalog[]
  summary: SupplierSummary
  activeMedicines: MedicineWithStockSummary[]
  filters: { search: string; active: 'all' | 'active' | 'inactive' }
}

export function SuppliersWorkspace({
  suppliers,
  summary,
  activeMedicines,
  filters,
}: SuppliersWorkspaceProps) {
  const router = useRouter()
  const pathname = usePathname()

  const [searchInput, setSearchInput] = useState(filters.search)
  const [activeFilter, setActiveFilter] = useState(filters.active)
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    suppliers[0]?.id ?? ''
  )

  const [supplierModal, setSupplierModal] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    supplier: SupplierWithCatalog | null
  }>({ open: false, mode: 'create', supplier: null })

  const [listingModal, setListingModal] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    supplierId: string
    listing: SupplierMedicineListing | null
  }>({ open: false, mode: 'create', supplierId: '', listing: null })

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)
  const [isPending, startTransition] = useTransition()

  const selectedSupplier =
    suppliers.find((s) => s.id === selectedSupplierId) ?? suppliers[0] ?? null

  const hasFilters = Boolean(filters.search || filters.active !== 'all')

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const params = new URLSearchParams()
    if (searchInput.trim()) params.set('q', searchInput.trim())
    if (activeFilter !== 'all') params.set('active', activeFilter)
    const qs = params.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname)
  }

  function clearFilters() {
    setSearchInput('')
    setActiveFilter('all')
    router.push(pathname)
  }

  function handleSuccess(message: string) {
    setSupplierModal({ open: false, mode: 'create', supplier: null })
    setListingModal({ open: false, mode: 'create', supplierId: '', listing: null })
    setFeedback({ type: 'success', message })
    router.refresh()
  }

  function handleToggleSupplier(supplier: SupplierWithCatalog) {
    setFeedback(null)
    startTransition(async () => {
      const res = await toggleSupplierStatusAction({
        id: supplier.id,
        is_active: !supplier.is_active,
      })
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error ?? 'Update failed.' })
        return
      }
      setFeedback({
        type: 'success',
        message: supplier.is_active
          ? `Deactivated supplier "${supplier.name}". Historical batch and event references remain preserved.`
          : `Reactivated supplier "${supplier.name}".`,
      })
      router.refresh()
    })
  }

  function handleToggleListing(listing: SupplierMedicineListing) {
    setFeedback(null)
    startTransition(async () => {
      const res = await toggleSupplierListingStatusAction({
        id: listing.id,
        is_active: !listing.is_active,
      })
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error ?? 'Update failed.' })
        return
      }
      setFeedback({
        type: 'success',
        message: listing.is_active
          ? `Deactivated "${listing.medicine_name}" listing for ${listing.supplier_name}.`
          : `Reactivated "${listing.medicine_name}" listing for ${listing.supplier_name}.`,
      })
      router.refresh()
    })
  }

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F766E]/10 text-[#0F766E]">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">
              Supplier Management
            </h1>
            <p className="text-xs text-muted-foreground">
              Hospital suppliers, medicine catalog listings, pricing, and
              manually confirmed availability.
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={() =>
            setSupplierModal({ open: true, mode: 'create', supplier: null })
          }
        >
          <Plus className="h-4 w-4" />
          Add Supplier
        </Button>
      </div>

      {/* Compact KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          compact
          label="Total Suppliers"
          value={summary.total_suppliers}
          icon={Users}
          note={`${summary.inactive_suppliers} inactive`}
        />
        <StatCard
          compact
          label="Active Suppliers"
          value={summary.active_suppliers}
          icon={CheckCircle2}
          bg="bg-emerald-100"
          color="text-emerald-700"
          note="Eligible for procurement"
        />
        <StatCard
          compact
          label="Active Catalog Listings"
          value={summary.total_active_listings}
          icon={Pill}
          bg="bg-sky-100"
          color="text-sky-700"
          note="Across active suppliers"
        />
        <StatCard
          compact
          label="Availability Source"
          value="Manual"
          icon={Building2}
          bg="bg-amber-100"
          color="text-amber-700"
          note="Reported vs. Confirmed"
        />
      </div>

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
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss"
            className="rounded p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Filter */}
      <div className="premium-card p-5">
        <form onSubmit={applyFilters} className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <label htmlFor="sup-search" className="sr-only">
              Search suppliers
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="sup-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search supplier name, contact, phone, license, or address..."
              className="premium-input w-full border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="sup-active" className="sr-only">
              Filter by status
            </label>
            <select
              id="sup-active"
              value={activeFilter}
              onChange={(e) =>
                setActiveFilter(
                  e.target.value as 'all' | 'active' | 'inactive'
                )
              }
              className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>

          <div className="flex items-center gap-2 md:col-span-3">
            <Button type="submit" size="sm">
              <Filter className="h-3.5 w-3.5" />
              Apply
            </Button>
            {hasFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearFilters}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear
              </Button>
            )}
          </div>
        </form>
      </div>

      {/* Directory + Selected Supplier Catalog */}
      {suppliers.length === 0 ? (
        <div className="premium-card flex flex-col items-center px-6 py-14 text-center">
          <Building2 className="mb-3 h-8 w-8 text-muted-foreground" />
          <p className="font-semibold text-[#0F172A]">No suppliers found</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Adjust your filters or add a new pharmaceutical supplier.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Supplier List */}
          <div className="space-y-3 lg:col-span-5">
            {suppliers.map((sup) => {
              const isSelected = selectedSupplier?.id === sup.id
              return (
                <div
                  key={sup.id}
                  onClick={() => setSelectedSupplierId(sup.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelectedSupplierId(sup.id)
                    }
                  }}
                  className={`premium-card cursor-pointer p-4 ${
                    isSelected
                      ? 'border-[#0F766E] ring-1 ring-[#0F766E]'
                      : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#0F172A]">{sup.name}</p>
                      {sup.license_number && (
                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          License: {sup.license_number}
                        </p>
                      )}
                    </div>
                    <MedicineActiveBadge isActive={sup.is_active} />
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      {sup.phone}
                      {sup.contact_person ? ` · ${sup.contact_person}` : ''}
                    </p>
                    {sup.email && (
                      <p className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        {sup.email}
                      </p>
                    )}
                    {sup.address && (
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        {sup.address}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
                    <span className="font-medium text-[#0F766E]">
                      {sup.active_listing_count} active /{' '}
                      {sup.total_listing_count} total listings
                    </span>
                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          setSupplierModal({
                            open: true,
                            mode: 'edit',
                            supplier: sup,
                          })
                        }
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant={sup.is_active ? 'destructive' : 'outline'}
                        size="xs"
                        disabled={isPending}
                        onClick={() => handleToggleSupplier(sup)}
                      >
                        <Power className="h-3 w-3" />
                        {sup.is_active ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Right: Selected Supplier Medicine Catalog */}
          <div className="lg:col-span-7">
            {selectedSupplier && (
              <div className="premium-card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
                  <div>
                    <h2 className="text-base font-bold text-[#0F172A]">
                      {selectedSupplier.name} — Medicine Catalog
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Availability is manually maintained (Reported vs.
                      Confirmed) — not live external warehouse inventory.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      setListingModal({
                        open: true,
                        mode: 'create',
                        supplierId: selectedSupplier.id,
                        listing: null,
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Medicine Listing
                  </Button>
                </div>

                {selectedSupplier.listings.length === 0 ? (
                  <div className="px-6 py-12 text-center text-xs text-muted-foreground">
                    No medicines listed for this supplier yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Medicine</th>
                          <th className="px-3 py-3 font-semibold">
                            Price &amp; Lead Time
                          </th>
                          <th className="px-3 py-3 font-semibold">
                            Reported Qty &amp; Status
                          </th>
                          <th className="px-3 py-3 font-semibold">Listing</th>
                          <th className="px-4 py-3 text-right font-semibold">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {selectedSupplier.listings.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <p className="flex items-center gap-1 font-semibold text-[#0F172A]">
                                {item.medicine_name}
                                {item.is_preferred && (
                                  <Star
                                    className="h-3.5 w-3.5 fill-amber-400 text-amber-500"
                                    aria-label="Preferred supplier"
                                  />
                                )}
                              </p>
                              <p className="text-muted-foreground">
                                {item.medicine_brand ?? 'Generic'} ·{' '}
                                {item.medicine_strength ?? '—'} ·{' '}
                                {item.medicine_form}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                              <p className="font-semibold text-[#0F766E]">
                                {formatINRCurrency(item.unit_price)}
                              </p>
                              <p className="text-muted-foreground">
                                {item.lead_time_days !== null
                                  ? `${item.lead_time_days}d lead time`
                                  : 'Lead time N/A'}
                              </p>
                            </td>
                            <td className="px-3 py-3">
                              <p className="font-bold tabular-nums text-[#0F172A]">
                                {item.reported_available_quantity}{' '}
                                <span className="font-normal text-muted-foreground">
                                  {item.medicine_unit}
                                </span>
                              </p>
                              <div className="mt-1">
                                <AvailabilityStatusBadge
                                  status={item.availability_status}
                                />
                              </div>
                              {item.last_availability_confirmed_at && (
                                <p className="mt-0.5 text-[10px] text-muted-foreground">
                                  Confirmed:{' '}
                                  {formatPharmacyISTDateTime(
                                    item.last_availability_confirmed_at
                                  )}
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <MedicineActiveBadge isActive={item.is_active} />
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <div className="inline-flex gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  onClick={() =>
                                    setListingModal({
                                      open: true,
                                      mode: 'edit',
                                      supplierId: selectedSupplier.id,
                                      listing: item,
                                    })
                                  }
                                >
                                  Edit
                                </Button>
                                <Button
                                  type="button"
                                  variant={
                                    item.is_active ? 'destructive' : 'outline'
                                  }
                                  size="xs"
                                  disabled={isPending}
                                  onClick={() => handleToggleListing(item)}
                                >
                                  {item.is_active ? 'Deactivate' : 'Activate'}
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
            )}
          </div>
        </div>
      )}

      {/* Supplier Add/Edit Modal */}
      {supplierModal.open && (
        <SupplierFormModal
          key={`${supplierModal.mode}-${supplierModal.supplier?.id ?? 'new'}`}
          mode={supplierModal.mode}
          supplier={supplierModal.supplier}
          onClose={() =>
            setSupplierModal({ open: false, mode: 'create', supplier: null })
          }
          onSuccess={handleSuccess}
        />
      )}

      {/* Supplier Listing Add/Edit Modal */}
      {listingModal.open && (
        <SupplierListingModal
          key={`${listingModal.mode}-${listingModal.listing?.id ?? 'new'}`}
          mode={listingModal.mode}
          supplierId={listingModal.supplierId}
          listing={listingModal.listing}
          activeMedicines={activeMedicines}
          onClose={() =>
            setListingModal({
              open: false,
              mode: 'create',
              supplierId: '',
              listing: null,
            })
          }
          onSuccess={handleSuccess}
        />
      )}
    </div>
  )
}

// ─── Supplier Add / Edit Modal ────────────────────────────────────────────────

function SupplierFormModal({
  mode,
  supplier,
  onClose,
  onSuccess,
}: {
  mode: 'create' | 'edit'
  supplier: SupplierWithCatalog | null
  onClose: () => void
  onSuccess: (msg: string) => void
}) {
  const [name, setName] = useState(supplier?.name ?? '')
  const [contactPerson, setContactPerson] = useState(
    supplier?.contact_person ?? ''
  )
  const [phone, setPhone] = useState(supplier?.phone ?? '')
  const [email, setEmail] = useState(supplier?.email ?? '')
  const [licenseNumber, setLicenseNumber] = useState(
    supplier?.license_number ?? ''
  )
  const [address, setAddress] = useState(supplier?.address ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        name,
        contact_person: contactPerson || null,
        phone,
        email: email || null,
        license_number: licenseNumber || null,
        address: address || null,
      }
      const res =
        mode === 'edit' && supplier
          ? await updateSupplierAction({ ...payload, id: supplier.id })
          : await createSupplierAction(payload)

      if (!res.success) {
        setError(res.error ?? 'Unable to save supplier.')
        return
      }
      onSuccess(
        mode === 'edit'
          ? `Updated supplier "${res.data?.name ?? name}".`
          : `Added supplier "${res.data?.name ?? name}".`
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-xl animate-enter">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-base font-bold text-[#0F172A]">
            {mode === 'edit' ? 'Edit Supplier' : 'Add Supplier'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">
                Supplier Name *
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Contact Person
              </label>
              <input
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Phone *
              </label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-99001-11001"
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                License Number
              </label>
              <input
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">
                Address
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'edit' ? 'Save Supplier' : 'Add Supplier'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Supplier Medicine Listing Modal ──────────────────────────────────────────

function SupplierListingModal({
  mode,
  supplierId,
  listing,
  activeMedicines,
  onClose,
  onSuccess,
}: {
  mode: 'create' | 'edit'
  supplierId: string
  listing: SupplierMedicineListing | null
  activeMedicines: MedicineWithStockSummary[]
  onClose: () => void
  onSuccess: (msg: string) => void
}) {
  const [medicineId, setMedicineId] = useState(
    listing?.medicine_id ?? activeMedicines[0]?.id ?? ''
  )
  const [unitPrice, setUnitPrice] = useState(
    listing ? String(listing.unit_price) : ''
  )
  const [leadTime, setLeadTime] = useState(
    listing?.lead_time_days !== null && listing?.lead_time_days !== undefined
      ? String(listing.lead_time_days)
      : '1'
  )
  const [reportedQty, setReportedQty] = useState(
    listing ? String(listing.reported_available_quantity) : '50'
  )
  const [availStatus, setAvailStatus] = useState<SupplierAvailabilityStatus>(
    listing?.availability_status ?? 'MANUAL_REPORTED'
  )
  const [isPreferred, setIsPreferred] = useState(listing?.is_preferred ?? false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const res =
        mode === 'edit' && listing
          ? await updateSupplierListingAction({
              id: listing.id,
              unit_price: Number(unitPrice),
              lead_time_days: leadTime === '' ? null : Number(leadTime),
              is_preferred: isPreferred,
              reported_available_quantity: Number(reportedQty),
              availability_status: availStatus,
            })
          : await createSupplierListingAction({
              supplier_id: supplierId,
              medicine_id: medicineId,
              unit_price: Number(unitPrice),
              lead_time_days: leadTime === '' ? null : Number(leadTime),
              is_preferred: isPreferred,
              reported_available_quantity: Number(reportedQty),
              availability_status: availStatus,
            })

      if (!res.success) {
        setError(res.error ?? 'Unable to save medicine listing.')
        return
      }
      onSuccess(
        mode === 'edit'
          ? 'Updated supplier medicine listing.'
          : 'Added medicine listing to supplier catalog.'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl animate-enter">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-base font-bold text-[#0F172A]">
            {mode === 'edit'
              ? `Edit Listing — ${listing?.medicine_name}`
              : 'Add Medicine Listing'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}

          {mode === 'create' && (
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Medicine *
              </label>
              <select
                required
                value={medicineId}
                onChange={(e) => setMedicineId(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                {activeMedicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.form})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Unit Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Lead Time (Days)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={leadTime}
                onChange={(e) => setLeadTime(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Reported Available Qty *
              </label>
              <input
                type="number"
                min={0}
                step={1}
                required
                value={reportedQty}
                onChange={(e) => setReportedQty(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Availability Status
              </label>
              <select
                value={availStatus}
                onChange={(e) =>
                  setAvailStatus(e.target.value as SupplierAvailabilityStatus)
                }
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="MANUAL_REPORTED">Reported (Unconfirmed)</option>
                <option value="CONFIRMED">Confirmed (Manual)</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={isPreferred}
              onChange={(e) => setIsPreferred(e.target.checked)}
              className="h-4 w-4 accent-[#0F766E]"
            />
            Mark as preferred supplier for this medicine
          </label>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'edit' ? 'Save Listing' : 'Add Listing'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
