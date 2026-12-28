'use client'

import Link from 'next/link'
import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Siren,
  Store,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { StatCard } from '@/components/dashboard/shell'
import type { EmergencyRequestStatus } from '@/types/database'
import {
  createEmergencyRequestAction,
  createNearbyPickupRequestAction,
} from '@/lib/pharmacy/actions'
import type {
  EmergencyFulfillmentMode,
  EmergencyItemCategory,
  PreviewEquipmentCatalogItem,
} from '@/lib/pharmacy/emf-hopping-types'
import type {
  EmergencyPriority,
  EmergencyQueueSummary,
  EmergencyRequestQueueItem,
} from '@/lib/pharmacy/emf-types'
import type { MedicineWithStockSummary } from '@/lib/pharmacy/types'
import { formatPharmacyISTDateTime } from '@/lib/pharmacy/utils'
import {
  EmergencyPriorityBadge,
  EmergencyStatusBadge,
  FulfillmentModeBadge,
  HoppingOperationalStatusBadge,
  ItemCategoryBadge,
} from './emf-badges'

type EmergencyQueueWorkspaceProps = {
  requests: EmergencyRequestQueueItem[]
  summary: EmergencyQueueSummary
  activeMedicines: MedicineWithStockSummary[]
  equipmentCatalog: readonly PreviewEquipmentCatalogItem[]
  canOpenPartnerSimulator: boolean
  filters: {
    search: string
    status: 'all' | EmergencyRequestStatus
    priority: 'all' | EmergencyPriority
    fulfillmentMode: 'all' | EmergencyFulfillmentMode
  }
  prefill?: {
    openCreate: boolean
    mode?: EmergencyFulfillmentMode
    medicineId?: string
    quantity?: number
    rxId?: string
    rxItemId?: string
  }
}

export function EmergencyQueueWorkspace({
  requests,
  summary,
  activeMedicines,
  equipmentCatalog,
  canOpenPartnerSimulator,
  filters,
  prefill,
}: EmergencyQueueWorkspaceProps) {
  const router = useRouter()
  const pathname = usePathname()

  const [searchInput, setSearchInput] = useState(filters.search)
  const [statusInput, setStatusInput] = useState(filters.status)
  const [priorityInput, setPriorityInput] = useState(filters.priority)
  const [modeInput, setModeInput] = useState(filters.fulfillmentMode)
  const [createOpen, setCreateOpen] = useState(Boolean(prefill?.openCreate))
  const [feedback, setFeedback] = useState<string | null>(null)

  const hasFilters = Boolean(
    filters.search ||
      filters.status !== 'all' ||
      filters.priority !== 'all' ||
      filters.fulfillmentMode !== 'all'
  )

  function applyFilters(e: React.FormEvent) {
    e.preventDefault()
    const params = new URLSearchParams()
    if (searchInput.trim()) params.set('q', searchInput.trim())
    if (statusInput !== 'all') params.set('status', statusInput)
    if (priorityInput !== 'all') params.set('priority', priorityInput)
    if (modeInput !== 'all') params.set('mode', modeInput)
    const qs = params.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname)
  }

  function clearFilters() {
    setSearchInput('')
    setStatusInput('all')
    setPriorityInput('all')
    setModeInput('all')
    router.push(pathname)
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-[#DC2626]">
            <Siren className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">
              Emergency Medicine Finder
            </h1>
            <p className="text-xs text-muted-foreground">
              Route urgent shortages to nearby partner stores or coordinate
              hospital procurement.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canOpenPartnerSimulator && (
            <Link
              href="/dashboard/admin/partner-stores"
              className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Store className="h-3.5 w-3.5" />
              Partner Stores
            </Link>
          )}
          <Button
            type="button"
            size="sm"
            variant="emergency"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4" />
            New Emergency Request
          </Button>
        </div>
      </div>

      {/* Compact KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          compact
          label="Active Unresolved"
          value={summary.active_unresolved_count}
          icon={AlertCircle}
          bg="bg-red-100"
          color="text-[#DC2626]"
          note={`${summary.critical_active_count} critical priority`}
        />
        <StatCard
          compact
          label="Pending Triage"
          value={summary.pending_count}
          icon={Clock}
          bg="bg-amber-100"
          color="text-amber-700"
          note="Awaiting store or supplier"
        />
        <StatCard
          compact
          label="Confirmed / Accepted"
          value={summary.accepted_count + summary.partially_fulfilled_count}
          icon={AlertTriangle}
          bg="bg-sky-100"
          color="text-sky-700"
          note="In progress for collection or receipt"
        />
        <StatCard
          compact
          label="Fulfilled Requests"
          value={summary.fulfilled_count}
          icon={CheckCircle2}
          bg="bg-emerald-100"
          color="text-emerald-700"
          note={`${summary.total_requests} total requests`}
        />
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filters & Queue */}
      <div className="premium-card overflow-hidden">
        <div className="border-b border-border p-5">
          <form onSubmit={applyFilters} className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search EMF code, item, partner store, supplier..."
                className="premium-input w-full border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={modeInput}
                onChange={(e) =>
                  setModeInput(
                    e.target.value as 'all' | EmergencyFulfillmentMode
                  )
                }
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="all">All Modes</option>
                <option value="NEARBY_STORE_PICKUP">Nearby Store Pickup</option>
                <option value="HOSPITAL_PROCUREMENT">
                  Hospital Procurement
                </option>
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={statusInput}
                onChange={(e) =>
                  setStatusInput(
                    e.target.value as 'all' | EmergencyRequestStatus
                  )
                }
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="ACCEPTED">Confirmed / Accepted</option>
                <option value="PARTIALLY_FULFILLED">Partially Fulfilled</option>
                <option value="FULFILLED">Fulfilled</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={priorityInput}
                onChange={(e) =>
                  setPriorityInput(e.target.value as 'all' | EmergencyPriority)
                }
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="all">All Priorities</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>

            <div className="flex items-center gap-2 md:col-span-2">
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
                </Button>
              )}
            </div>
          </form>
        </div>

        {requests.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-muted-foreground">
            No emergency medicine requests match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50/90 text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">
                    Reference &amp; Created (IST)
                  </th>
                  <th className="px-4 py-3.5 font-semibold">Item &amp; Mode</th>
                  <th className="px-4 py-3.5 font-semibold">Qty Progress</th>
                  <th className="px-4 py-3.5 font-semibold">Priority</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 font-semibold">
                    Partner Store / Supplier
                  </th>
                  <th className="px-5 py-3.5 text-right font-semibold">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {requests.map((req) => (
                  <tr
                    key={req.id}
                    className="align-top transition-colors hover:bg-slate-50/70"
                  >
                    <td className="whitespace-nowrap px-5 py-4 text-xs">
                      <p className="font-mono font-semibold text-[#0F172A]">
                        EMF-{req.id.slice(0, 8).toUpperCase()}
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        {formatPharmacyISTDateTime(req.created_at)} IST
                      </p>
                    </td>
                    <td className="px-4 py-4 text-xs">
                      <p className="font-semibold text-[#0F172A]">
                        {req.medicine_name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <FulfillmentModeBadge mode={req.fulfillment_mode} />
                        <ItemCategoryBadge category={req.item_category} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs tabular-nums">
                      <p className="font-bold text-[#0F172A]">
                        {req.quantity_fulfilled} / {req.quantity_needed}{' '}
                        <span className="font-normal text-muted-foreground">
                          {req.medicine_unit}
                        </span>
                      </p>
                      {req.remaining_quantity > 0 && (
                        <p className="mt-0.5 text-[11px] text-[#DC2626]">
                          {req.remaining_quantity} remaining
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <EmergencyPriorityBadge priority={req.priority} />
                    </td>
                    <td className="px-4 py-4">
                      {req.fulfillment_mode === 'NEARBY_STORE_PICKUP' &&
                      req.operational_status ? (
                        <HoppingOperationalStatusBadge
                          status={req.operational_status}
                        />
                      ) : (
                        <EmergencyStatusBadge status={req.status} />
                      )}
                    </td>
                    <td className="px-4 py-4 text-xs">
                      {req.fulfillment_mode === 'NEARBY_STORE_PICKUP' ? (
                        <>
                          <p className="font-medium text-[#0F172A]">
                            {req.active_partner_store_name
                              ? `${req.active_partner_store_name} (${req.active_partner_store_distance_km} km)`
                              : 'No store accepted yet'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {req.attempts_count} store
                            {req.attempts_count === 1 ? '' : 's'} attempted
                          </p>
                        </>
                      ) : (
                        <p className="font-medium text-[#0F172A]">
                          {req.selected_supplier_name ??
                            `${req.matching_supplier_count} matching active supplier${
                              req.matching_supplier_count === 1 ? '' : 's'
                            }`}
                        </p>
                      )}
                      {req.linked_prescription_id && (
                        <p className="mt-0.5 font-mono text-[11px] text-[#0F766E]">
                          Linked RX-
                          {req.linked_prescription_id.slice(0, 8).toUpperCase()}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <Link
                        href={`/dashboard/pharmacist/emergency/${req.id}`}
                        className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Manage Request
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {createOpen && (
        <CreateEmergencyRequestModal
          activeMedicines={activeMedicines}
          equipmentCatalog={equipmentCatalog}
          prefill={prefill}
          onClose={() => setCreateOpen(false)}
          onCreated={(reqId) => {
            setCreateOpen(false)
            setFeedback('Emergency request created.')
            router.push(`/dashboard/pharmacist/emergency/${reqId}`)
          }}
        />
      )}
    </div>
  )
}

function CreateEmergencyRequestModal({
  activeMedicines,
  equipmentCatalog,
  prefill,
  onClose,
  onCreated,
}: {
  activeMedicines: MedicineWithStockSummary[]
  equipmentCatalog: readonly PreviewEquipmentCatalogItem[]
  prefill?: {
    mode?: EmergencyFulfillmentMode
    medicineId?: string
    quantity?: number
    rxId?: string
    rxItemId?: string
  }
  onClose: () => void
  onCreated: (requestId: string) => void
}) {
  const [fulfillmentMode, setFulfillmentMode] =
    useState<EmergencyFulfillmentMode>(prefill?.mode ?? 'NEARBY_STORE_PICKUP')
  const [itemCategory, setItemCategory] =
    useState<EmergencyItemCategory>('MEDICINE')
  const [medicineId, setMedicineId] = useState(
    prefill?.medicineId &&
      activeMedicines.some((m) => m.id === prefill.medicineId)
      ? prefill.medicineId
      : activeMedicines[0]?.id ?? ''
  )
  const [equipmentId, setEquipmentId] = useState(equipmentCatalog[0]?.id ?? '')
  const [quantity, setQuantity] = useState(
    prefill?.quantity && prefill.quantity > 0 ? String(prefill.quantity) : '5'
  )
  const [priority, setPriority] = useState<EmergencyPriority>('HIGH')
  const [searchRadiusKm, setSearchRadiusKm] = useState('5')
  const [timeoutSeconds, setTimeoutSeconds] = useState('120')
  const [attendantName, setAttendantName] = useState('')
  const [reason, setReason] = useState(
    prefill?.rxId
      ? `Shortage escalation for prescription RX-${prefill.rxId.slice(0, 8).toUpperCase()} (no eligible generic alternative in usable stock).`
      : ''
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const filteredEquipment = equipmentCatalog.filter(
    (item) => item.category === itemCategory
  )

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      if (fulfillmentMode === 'HOSPITAL_PROCUREMENT') {
        const res = await createEmergencyRequestAction({
          medicine_id: medicineId,
          quantity_needed: Number(quantity),
          priority,
          reason,
          linked_prescription_id: prefill?.rxId ?? null,
          linked_prescription_item_id: prefill?.rxItemId ?? null,
        })
        if (!res.success || !res.data) {
          setError(res.error ?? 'Unable to create emergency request.')
          return
        }
        onCreated(res.data.id)
        return
      }

      const selectedKey =
        itemCategory === 'MEDICINE'
          ? medicineId
          : filteredEquipment.some((i) => i.id === equipmentId)
            ? equipmentId
            : (filteredEquipment[0]?.id ?? '')

      const res = await createNearbyPickupRequestAction({
        item_category: itemCategory,
        item_key: selectedKey,
        quantity_needed: Number(quantity),
        priority,
        reason,
        search_radius_km: Number(searchRadiusKm) || 5,
        response_timeout_seconds: Number(timeoutSeconds) || 120,
        linked_prescription_id:
          itemCategory === 'MEDICINE' ? (prefill?.rxId ?? null) : null,
        linked_prescription_item_id:
          itemCategory === 'MEDICINE' ? (prefill?.rxItemId ?? null) : null,
        attendant_name: attendantName.trim() || null,
      })
      if (!res.success || !res.data) {
        setError(res.error ?? 'Unable to create nearby store pickup request.')
        return
      }
      onCreated(res.data.id)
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
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl animate-enter">
        {/* Sticky Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              Create Emergency Request
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Choose external partner store pickup or hospital stock procurement.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {/* Scrollable Form Body */}
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Fulfillment Mode Selector */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
                Fulfillment Mode *
              </label>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setFulfillmentMode('NEARBY_STORE_PICKUP')}
                  className={`rounded-xl border p-3 text-left text-xs transition-colors ${
                    fulfillmentMode === 'NEARBY_STORE_PICKUP'
                      ? 'border-[#0EA5E9] bg-sky-50 text-sky-950'
                      : 'border-border bg-background text-muted-foreground hover:bg-slate-50'
                  }`}
                >
                  <p className="font-semibold">Nearby Medical Store Pickup</p>
                  <p className="mt-0.5 text-[11px]">
                    Nearest-first partner store hopping. Hospital stock unchanged.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFulfillmentMode('HOSPITAL_PROCUREMENT')
                    setItemCategory('MEDICINE')
                  }}
                  className={`rounded-xl border p-3 text-left text-xs transition-colors ${
                    fulfillmentMode === 'HOSPITAL_PROCUREMENT'
                      ? 'border-[#0F766E] bg-teal-50 text-teal-950'
                      : 'border-border bg-background text-muted-foreground hover:bg-slate-50'
                  }`}
                >
                  <p className="font-semibold">Hospital Procurement</p>
                  <p className="mt-0.5 text-[11px]">
                    Receive stock from a supplier into hospital inventory.
                  </p>
                </button>
              </div>
            </div>

            {prefill?.rxId && (
              <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
                Linked to Prescription{' '}
                <strong className="font-mono">
                  RX-{prefill.rxId.slice(0, 8).toUpperCase()}
                </strong>{' '}
                (does not mark prescription as hospital-dispensed).
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
              >
                {error}
              </div>
            )}

            {/* Two-Column Item Category & Item Selection */}
            <div className="grid gap-3 sm:grid-cols-2">
              {fulfillmentMode === 'NEARBY_STORE_PICKUP' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                    Item Category *
                  </label>
                  <select
                    value={itemCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as EmergencyItemCategory
                      setItemCategory(nextCat)
                      const firstEquip = equipmentCatalog.find(
                        (i) => i.category === nextCat
                      )
                      if (firstEquip) setEquipmentId(firstEquip.id)
                    }}
                    disabled={Boolean(prefill?.rxId)}
                    className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                  >
                    <option value="MEDICINE">Medicine</option>
                    <option value="MEDICAL_EQUIPMENT">Medical Equipment</option>
                    <option value="MEDICAL_SUPPLIES">Medical Supplies</option>
                  </select>
                </div>
              )}

              <div
                className={
                  fulfillmentMode === 'HOSPITAL_PROCUREMENT'
                    ? 'sm:col-span-2'
                    : ''
                }
              >
                {itemCategory === 'MEDICINE' ? (
                  <>
                    <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                      Active Medicine *
                    </label>
                    <select
                      required
                      value={medicineId}
                      onChange={(e) => setMedicineId(e.target.value)}
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    >
                      {activeMedicines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.usable_stock} {m.unit} usable
                          {m.requires_prescription ? ' · Rx' : ''})
                        </option>
                      ))}
                    </select>
                  </>
                ) : (
                  <>
                    <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                      Equipment / Supply Item *
                    </label>
                    <select
                      required
                      value={
                        filteredEquipment.some((i) => i.id === equipmentId)
                          ? equipmentId
                          : (filteredEquipment[0]?.id ?? '')
                      }
                      onChange={(e) => setEquipmentId(e.target.value)}
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    >
                      {filteredEquipment.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.unit})
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
            </div>

            {/* Two-Column Quantity & Priority */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                  Quantity Needed *
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                  Priority *
                </label>
                <select
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as EmergencyPriority)
                  }
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                >
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </div>
            </div>

            {fulfillmentMode === 'NEARBY_STORE_PICKUP' && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                      Search Radius (km)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      step={1}
                      value={searchRadiusKm}
                      onChange={(e) => setSearchRadiusKm(e.target.value)}
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                      Store Response Timeout (sec)
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={600}
                      step={15}
                      value={timeoutSeconds}
                      onChange={(e) => setTimeoutSeconds(e.target.value)}
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                    Authorized Attendant Name (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={attendantName}
                    onChange={(e) => setAttendantName(e.target.value)}
                    placeholder="Optional name of attendant collecting the order"
                    className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                Clinical / Operational Reason (min 10 chars) *
              </label>
              <textarea
                rows={3}
                required
                minLength={10}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why urgent sourcing is required..."
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          {/* Sticky Modal Footer */}
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-slate-50/70 px-5 py-3.5">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="emergency" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {fulfillmentMode === 'NEARBY_STORE_PICKUP'
                ? 'Start Nearest-Store Search'
                : 'Create Procurement Request'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
