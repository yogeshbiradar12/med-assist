'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  PackageCheck,
  Phone,
  ShieldAlert,
  Star,
  X,
  XCircle,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  cancelEmergencyRequestAction,
  receiveEmergencyProcurementAction,
  recordSupplierConfirmationAction,
} from '@/lib/pharmacy/actions'
import type {
  EmergencyRequestDetail,
  EmergencySupplierMatch,
} from '@/lib/pharmacy/emf-types'
import {
  formatINRCurrency,
  formatPharmacyISTDateTime,
  getTodayISTDate,
} from '@/lib/pharmacy/utils'
import {
  AvailabilityStatusBadge,
  EmergencyPriorityBadge,
  EmergencyStatusBadge,
  FulfillmentModeBadge,
  HoppingOperationalStatusBadge,
} from './emf-badges'
import { EmfHoppingDetailPanel } from './emf-hopping-detail-panel'

export function EmergencyDetailClient({
  request,
  canOpenPartnerSimulator = false,
}: {
  request: EmergencyRequestDetail
  canOpenPartnerSimulator?: boolean
}) {
  const router = useRouter()
  const [confirmModal, setConfirmModal] = useState<{
    supplier: EmergencySupplierMatch
    action: 'CONFIRMED' | 'REJECTED'
  } | null>(null)
  const [receiveModalOpen, setReceiveModalOpen] = useState(false)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const isActive =
    request.status === 'PENDING' ||
    request.status === 'ACCEPTED' ||
    request.status === 'PARTIALLY_FULFILLED'

  const isNearbyPickup = request.fulfillment_mode === 'NEARBY_STORE_PICKUP'

  const canReceiveProcurement =
    !isNearbyPickup &&
    (request.status === 'ACCEPTED' ||
      request.status === 'PARTIALLY_FULFILLED') &&
    Boolean(request.selected_supplier_id) &&
    request.remaining_quantity > 0

  const selectedSupplierMatch =
    request.matching_suppliers.find(
      (m) => m.supplier_id === request.selected_supplier_id
    ) ?? null

  function handleSuccess(message: string) {
    setConfirmModal(null)
    setReceiveModalOpen(false)
    setCancelModalOpen(false)
    setFeedback({ type: 'success', message })
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="premium-card p-6 space-y-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-2xl font-bold text-[#0F172A]">
                EMF-{request.id.slice(0, 8).toUpperCase()}
              </h1>
              <FulfillmentModeBadge mode={request.fulfillment_mode} />
              {isNearbyPickup && request.operational_status ? (
                <HoppingOperationalStatusBadge
                  status={request.operational_status}
                />
              ) : (
                <EmergencyStatusBadge status={request.status} />
              )}
              <EmergencyPriorityBadge priority={request.priority} />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[#0F172A]">
              {request.medicine_name}
              {request.medicine_strength ? ` · ${request.medicine_strength}` : ''}{' '}
              ({request.medicine_form})
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Requested by {request.requested_by_name} on{' '}
              {formatPharmacyISTDateTime(request.created_at)} IST
              {request.procurement_reference && (
                <>
                  {' '}
                  · Procurement Ref:{' '}
                  <code className="font-mono font-semibold text-[#0F766E]">
                    {request.procurement_reference}
                  </code>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canReceiveProcurement && (
              <Button type="button" onClick={() => setReceiveModalOpen(true)}>
                <PackageCheck className="h-4 w-4" />
                Receive Procurement Stock
              </Button>
            )}
            {isActive && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setCancelModalOpen(true)}
              >
                <XCircle className="h-4 w-4" />
                Cancel Request
              </Button>
            )}
          </div>
        </div>

        {/* Metrics & Reason */}
        <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-4 text-xs">
          <div className="rounded-xl border border-border bg-slate-50/70 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Quantity Needed
            </p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-[#0F172A]">
              {request.quantity_needed} {request.medicine_unit}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-slate-50/70 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Fulfilled
            </p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700">
              {request.quantity_fulfilled} {request.medicine_unit}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-slate-50/70 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Remaining Shortage
            </p>
            <p
              className={`mt-0.5 text-lg font-bold tabular-nums ${
                request.remaining_quantity > 0
                  ? 'text-[#DC2626]'
                  : 'text-emerald-700'
              }`}
            >
              {request.remaining_quantity} {request.medicine_unit}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-slate-50/70 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {isNearbyPickup ? 'Active / Accepted Store' : 'Selected Supplier'}
            </p>
            <p className="mt-0.5 text-sm font-bold text-[#0F766E]">
              {isNearbyPickup
                ? (request.active_partner_store_name ?? 'Searching / Unresolved')
                : (request.selected_supplier_name ?? 'None confirmed yet')}
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-700">
          <span className="font-semibold text-[#0F172A]">Reason:</span>{' '}
          {request.reason}
        </p>

        {/* Linked Prescription Handoff Banner */}
        {request.linked_prescription_id && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-teal-950">
            <div>
              <p className="font-semibold text-[#0F766E]">
                Linked to Prescription RX-
                {request.linked_prescription_id.slice(0, 8).toUpperCase()}
              </p>
              <p className="mt-0.5 text-teal-900">
                {isNearbyPickup
                  ? 'External partner store pickup never marks the hospital prescription as hospital-dispensed and never alters hospital stock.'
                  : request.status === 'FULFILLED'
                    ? 'Procurement stock has been added to inventory. Return to the prescription to perform normal authorized FEFO dispensing.'
                    : 'Procurement does not automatically dispense the prescription. Confirm supplier and receive stock first.'}
              </p>
            </div>
            <Link
              href={`/dashboard/pharmacist/dispensing/${request.linked_prescription_id}`}
              className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              Return to Prescription
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-2.5 rounded-xl border p-4 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Fulfillment Mode Workspace: Nearby Store Hopping vs Hospital Procurement */}
      {isNearbyPickup ? (
        <EmfHoppingDetailPanel
          request={request}
          canOpenPartnerSimulator={canOpenPartnerSimulator}
        />
      ) : (
        <>
          {/* Deterministic Matching Suppliers */}
          <section className="premium-card overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Matching Active Suppliers ({request.matching_suppliers.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Deterministic exact medicine ID match across active suppliers and
            active listings only. Confirm availability manually before
            procurement receipt; no external orders are placed automatically.
          </p>
        </div>

        {request.matching_suppliers.length === 0 ? (
          <div className="flex items-start gap-3 p-5 text-xs text-red-900 bg-red-50/60">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
            <div>
              <p className="font-bold text-[#DC2626]">
                Unresolved Shortage — No Active Supplier Listings Found
              </p>
              <p className="mt-1 text-red-800">
                No active supplier currently lists{' '}
                <strong>{request.medicine_name}</strong>. Add a verified
                supplier listing in Supplier Management or escalate manually.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 font-semibold">Supplier</th>
                  <th className="px-4 py-3 font-semibold">
                    Reported Availability
                  </th>
                  <th className="px-4 py-3 font-semibold">Price &amp; Lead</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">
                    Confirmation Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {request.matching_suppliers.map((match) => {
                  const isSelected =
                    request.selected_supplier_id === match.supplier_id
                  return (
                    <tr
                      key={match.listing_id}
                      className={isSelected ? 'bg-teal-50/40' : ''}
                    >
                      <td className="px-5 py-3.5">
                        <p className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                          <Building2 className="h-3.5 w-3.5 text-[#0F766E]" />
                          {match.supplier_name}
                          {match.is_preferred && (
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          )}
                          {isSelected && (
                            <span className="rounded bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              Selected
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-muted-foreground">
                          <Phone className="h-3 w-3" />
                          {match.supplier_phone}
                          {match.supplier_contact_person
                            ? ` · ${match.supplier_contact_person}`
                            : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold tabular-nums text-[#0F172A]">
                          {match.reported_available_quantity}{' '}
                          {request.medicine_unit}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] font-medium ${
                            match.meets_full_quantity
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {match.meets_full_quantity
                            ? 'Covers remaining need'
                            : 'Partial / insufficient qty'}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                        <p className="font-semibold text-[#0F766E]">
                          {formatINRCurrency(match.unit_price)}
                        </p>
                        <p className="text-muted-foreground">
                          {match.lead_time_days !== null
                            ? `${match.lead_time_days}d lead`
                            : 'N/A'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <AvailabilityStatusBadge
                          status={match.availability_status}
                        />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        {isActive ? (
                          <div className="inline-flex gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant={isSelected ? 'outline' : 'default'}
                              onClick={() =>
                                setConfirmModal({
                                  supplier: match,
                                  action: 'CONFIRMED',
                                })
                              }
                            >
                              {isSelected
                                ? 'Re-Confirm'
                                : 'Confirm & Select'}
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="destructive"
                              onClick={() =>
                                setConfirmModal({
                                  supplier: match,
                                  action: 'REJECTED',
                                })
                              }
                            >
                              Mark Unable
                            </Button>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

          {/* Separate Mode Notice */}
          <section className="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-4 text-xs text-slate-700">
            <p className="font-semibold text-[#0F172A]">
              Hospital Procurement Mode (Separate From Nearby Medical Store
              Pickup)
            </p>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              Hospital procurement receives stock directly into MED ASSIST
              pharmacy inventory. For external patient pickup without touching
              hospital stock, create a{' '}
              <strong>Nearby Medical Store Pickup</strong> EMF request.
            </p>
          </section>
        </>
      )}

      {/* Append-Only Emergency Request Event Timeline */}
      <section className="premium-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Emergency Request Event Timeline ({request.events.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Append-only audit log in IST (cannot be edited or deleted).
            </p>
          </div>
          <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </div>

        <div className="divide-y divide-border">
          {request.events.map((evt) => (
            <div
              key={evt.id}
              className="flex flex-col gap-1 px-5 py-3.5 text-xs sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F172A]">
                    {evt.event_type}
                  </span>
                  {evt.previous_status &&
                    evt.new_status &&
                    evt.previous_status !== evt.new_status && (
                      <span className="text-[11px] font-medium text-[#0F766E]">
                        {evt.previous_status} → {evt.new_status}
                      </span>
                    )}
                  {evt.supplier_name && (
                    <span className="font-medium text-slate-700">
                      · {evt.supplier_name}
                    </span>
                  )}
                  {evt.quantity !== null && (
                    <span className="font-semibold tabular-nums text-[#0F172A]">
                      · Qty: {evt.quantity}
                    </span>
                  )}
                  {evt.procurement_reference && (
                    <span className="font-mono text-[11px] text-[#0F766E]">
                      · Ref: {evt.procurement_reference}
                    </span>
                  )}
                </div>
                {evt.notes && (
                  <p className="text-muted-foreground">{evt.notes}</p>
                )}
              </div>

              <div className="whitespace-nowrap text-right text-[11px] text-muted-foreground">
                <p className="font-medium text-[#0F172A]">
                  {evt.performed_by_name}
                </p>
                <p className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatPharmacyISTDateTime(evt.created_at)} IST
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Supplier Confirmation Modal */}
      {confirmModal && (
        <SupplierConfirmModal
          requestId={request.id}
          match={confirmModal.supplier}
          action={confirmModal.action}
          unit={request.medicine_unit}
          onClose={() => setConfirmModal(null)}
          onSuccess={handleSuccess}
        />
      )}

      {/* Receive Procurement Stock Modal */}
      {receiveModalOpen && request.selected_supplier_id && (
        <ReceiveProcurementModal
          request={request}
          supplierId={request.selected_supplier_id}
          suggestedUnitCost={selectedSupplierMatch?.unit_price ?? 0}
          onClose={() => setReceiveModalOpen(false)}
          onSuccess={handleSuccess}
        />
      )}

      {/* Cancel Request Modal */}
      {cancelModalOpen && (
        <CancelRequestModal
          requestId={request.id}
          onClose={() => setCancelModalOpen(false)}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  )
}

function SupplierConfirmModal({
  requestId,
  match,
  action,
  unit,
  onClose,
  onSuccess,
}: {
  requestId: string
  match: EmergencySupplierMatch
  action: 'CONFIRMED' | 'REJECTED'
  unit: string
  onClose: () => void
  onSuccess: (msg: string) => void
}) {
  const [confirmedQty, setConfirmedQty] = useState(
    String(match.reported_available_quantity)
  )
  const [notes, setNotes] = useState(
    action === 'CONFIRMED'
      ? `Confirmed availability by phone with ${match.supplier_name}.`
      : `${match.supplier_name} unable to fulfill; switching to alternate supplier.`
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const res = await recordSupplierConfirmationAction({
        request_id: requestId,
        supplier_id: match.supplier_id,
        action,
        confirmed_quantity:
          action === 'CONFIRMED' ? Number(confirmedQty) : null,
        notes,
      })
      if (!res.success) {
        setError(res.error ?? 'Failed to record supplier confirmation.')
        return
      }
      onSuccess(
        action === 'CONFIRMED'
          ? `Confirmed ${match.supplier_name} for procurement.`
          : `Recorded rejection from ${match.supplier_name}. You can select an alternate supplier.`
      )
    })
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
            {action === 'CONFIRMED'
              ? `Confirm Supplier — ${match.supplier_name}`
              : `Mark Supplier Unable — ${match.supplier_name}`}
          </h2>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
          {action === 'CONFIRMED' && (
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Confirmed Available Quantity ({unit}) *
              </label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={confirmedQty}
                onChange={(e) => setConfirmedQty(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-semibold">
              Confirmation Notes *
            </label>
            <textarea
              rows={3}
              required
              minLength={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={action === 'REJECTED' ? 'emergency' : 'default'}
              disabled={saving}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {action === 'CONFIRMED' ? 'Confirm Supplier' : 'Record Rejection'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ReceiveProcurementModal({
  request,
  supplierId,
  suggestedUnitCost,
  onClose,
  onSuccess,
}: {
  request: EmergencyRequestDetail
  supplierId: string
  suggestedUnitCost: number
  onClose: () => void
  onSuccess: (msg: string) => void
}) {
  const todayIST = getTodayISTDate()
  const [batchNumber, setBatchNumber] = useState('')
  const [quantity, setQuantity] = useState(String(request.remaining_quantity))
  const [unitCost, setUnitCost] = useState(
    suggestedUnitCost > 0 ? suggestedUnitCost.toFixed(2) : ''
  )
  const [sellingPrice, setSellingPrice] = useState(
    suggestedUnitCost > 0 ? (suggestedUnitCost * 1.4).toFixed(2) : ''
  )
  const [mfgDate, setMfgDate] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [procurementRef, setProcurementRef] = useState(
    `PO-EMF-${request.id.slice(0, 6).toUpperCase()}`
  )
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const res = await receiveEmergencyProcurementAction({
        request_id: request.id,
        supplier_id: supplierId,
        medicine_id: request.medicine_id,
        batch_number: batchNumber,
        quantity: Number(quantity),
        unit_cost: Number(unitCost),
        selling_price: Number(sellingPrice),
        manufacture_date: mfgDate || null,
        expiry_date: expiryDate,
        procurement_reference: procurementRef,
        notes: notes || null,
      })
      if (!res.success || !res.data) {
        setError(res.error ?? 'Failed to receive procurement stock.')
        return
      }
      onSuccess(
        `Received ${res.data.batch.quantity} ${request.medicine_unit} (Batch ${res.data.batch.batch_number}) into pharmacy inventory and updated request status to ${res.data.request.status}.`
      )
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card shadow-xl animate-enter">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              Receive Emergency Procurement Stock
            </h2>
            <p className="text-xs text-muted-foreground">
              {request.medicine_name} · Supplier:{' '}
              {request.selected_supplier_name}
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Batch Number *
              </label>
              <input
                required
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="e.g., EMF-2026-01"
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Received Qty (max {request.remaining_quantity}) *
              </label>
              <input
                type="number"
                min={1}
                max={request.remaining_quantity}
                step={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Unit Cost (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Selling Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Manufacture Date (Optional)
              </label>
              <input
                type="date"
                value={mfgDate}
                onChange={(e) => setMfgDate(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Expiry Date (IST) *
              </label>
              <input
                type="date"
                min={todayIST}
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">
                Procurement Reference *
              </label>
              <input
                required
                value={procurementRef}
                onChange={(e) => setProcurementRef(e.target.value)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">
                Receipt Notes (Optional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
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
              Confirm Atomic Receipt
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function CancelRequestModal({
  requestId,
  onClose,
  onSuccess,
}: {
  requestId: string
  onClose: () => void
  onSuccess: (msg: string) => void
}) {
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const res = await cancelEmergencyRequestAction({
        request_id: requestId,
        notes,
      })
      if (!res.success) {
        setError(res.error ?? 'Unable to cancel request.')
        return
      }
      onSuccess('Emergency request cancelled and logged to timeline.')
    })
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
            Cancel Emergency Request
          </h2>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-semibold">
              Cancellation Reason (min 5 chars) *
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Keep Request
            </Button>
            <Button type="submit" variant="emergency" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
