'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  Bell,
  Boxes,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Loader2,
  MapPin,
  Package,
  PackageCheck,
  Phone,
  RefreshCw,
  ShieldCheck,
  Store,
  Timer,
  X,
  XCircle,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { StatCard } from '@/components/dashboard/shell'
import {
  getPatientPickupOtpPreviewAction,
  partnerStoreRespondAction,
  partnerStoreUpdatePackingAction,
} from '@/lib/pharmacy/actions'
import type {
  PartnerStoreSimulatorOverview,
  PatientPickupOtpPreview,
  PickupCollectorType,
} from '@/lib/pharmacy/emf-hopping-types'
import {
  formatINRCurrency,
  formatPharmacyISTDateTime,
} from '@/lib/pharmacy/utils'
import {
  EmergencyPriorityBadge,
  HoppingOperationalStatusBadge,
  ItemCategoryBadge,
} from './emf-badges'

export function PartnerStoreSimulatorClient({
  overview,
}: {
  overview: PartnerStoreSimulatorOverview
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)
  const [rxVerifiedByReqId, setRxVerifiedByReqId] = useState<
    Record<string, boolean>
  >({})
  const [otpInputByReqId, setOtpInputByReqId] = useState<
    Record<string, string>
  >({})
  const [collectorTypeByReqId, setCollectorTypeByReqId] = useState<
    Record<string, PickupCollectorType>
  >({})
  const [collectorNameByReqId, setCollectorNameByReqId] = useState<
    Record<string, string>
  >({})
  const [patientPreview, setPatientPreview] =
    useState<PatientPickupOtpPreview | null>(null)
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null)

  const selectedStore =
    overview.stores.find((s) => s.id === overview.selected_store_id) ??
    overview.stores[0]

  function switchStore(storeId: string) {
    setFeedback(null)
    router.push(
      `/dashboard/admin/partner-stores?storeId=${encodeURIComponent(storeId)}`
    )
  }

  function handleRespond(
    requestId: string,
    decision: 'ACCEPT' | 'REJECT' | 'INSUFFICIENT_STOCK'
  ) {
    if (!selectedStore) return
    setFeedback(null)
    startTransition(async () => {
      const res = await partnerStoreRespondAction({
        request_id: requestId,
        store_id: selectedStore.id,
        decision,
        notes:
          decision === 'ACCEPT'
            ? `Confirmed stock available and reserved at ${selectedStore.name}.`
            : decision === 'INSUFFICIENT_STOCK'
              ? `Insufficient unreserved stock at ${selectedStore.name}.`
              : `Declined by operator at ${selectedStore.name}.`,
      })
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to record store response.',
        })
        return
      }
      const nextStore = res.data?.hopping?.current_store_name
      setFeedback({
        type: 'success',
        message:
          decision === 'ACCEPT'
            ? `Accepted & reserved stock at ${selectedStore.name}. Automatic hopping stopped.`
            : nextStore
              ? `${decision === 'INSUFFICIENT_STOCK' ? 'Reported insufficient stock' : 'Rejected request'} — automatically hopped to next nearest store: ${nextStore}.`
              : `${decision === 'INSUFFICIENT_STOCK' ? 'Reported insufficient stock' : 'Rejected request'} — no more eligible stores in current radius.`,
      })
      router.refresh()
    })
  }

  function handlePackingAction(
    order: PartnerStoreSimulatorOverview['active_accepted'][number],
    action:
      | 'START_PACKING'
      | 'RECORD_PRESCRIPTION_VERIFICATION'
      | 'MARK_READY_FOR_PICKUP'
      | 'COMPLETE_COLLECTION'
  ) {
    if (!selectedStore) return
    setFeedback(null)
    startTransition(async () => {
      const requestId = order.request_id
      const submittedOtp =
        action === 'COMPLETE_COLLECTION'
          ? (otpInputByReqId[requestId] ?? '').trim()
          : null
      const selectedCollectorType: PickupCollectorType =
        collectorTypeByReqId[requestId] ?? 'PATIENT'
      const defaultName =
        selectedCollectorType === 'AUTHORIZED_ATTENDANT'
          ? (order.attendant_name ?? '')
          : (order.patient_name ?? '')
      const submittedCollectorName =
        action === 'COMPLETE_COLLECTION'
          ? (collectorNameByReqId[requestId] ?? defaultName).trim() || null
          : null

      const res = await partnerStoreUpdatePackingAction({
        request_id: requestId,
        store_id: selectedStore.id,
        action,
        prescription_verified:
          action === 'RECORD_PRESCRIPTION_VERIFICATION'
            ? true
            : action === 'START_PACKING' || action === 'MARK_READY_FOR_PICKUP'
              ? order.prescription_verified ||
                Boolean(rxVerifiedByReqId[requestId])
              : undefined,
        pickup_otp: submittedOtp,
        collector_type:
          action === 'COMPLETE_COLLECTION' ? selectedCollectorType : null,
        collector_name: submittedCollectorName,
      })
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to update packing status.',
        })
        router.refresh()
        return
      }
      if (action === 'COMPLETE_COLLECTION') {
        setOtpInputByReqId((prev) => ({ ...prev, [requestId]: '' }))
        if (patientPreview?.request_id === requestId) {
          setPatientPreview(null)
        }
      }
      const messages = {
        START_PACKING: 'Order moved to PACKING.',
        RECORD_PRESCRIPTION_VERIFICATION:
          'Partner pharmacist prescription verification recorded and persisted.',
        MARK_READY_FOR_PICKUP:
          'Order marked READY FOR PICKUP. A 6-digit pickup OTP was generated server-side for the patient/attendant (not shown to store staff).',
        COMPLETE_COLLECTION:
          'OTP verified and collection completed. External store reserved stock deducted once; hospital inventory untouched.',
      }
      setFeedback({ type: 'success', message: messages[action] })
      router.refresh()
    })
  }

  async function handleOpenPatientPreview(requestId: string) {
    setLoadingPreviewId(requestId)
    setFeedback(null)
    try {
      const res = await getPatientPickupOtpPreviewAction(requestId)
      if (!res.success || !res.data) {
        setFeedback({
          type: 'error',
          message:
            res.error ??
            'Unable to open fictional Patient/Attendant Notification Preview.',
        })
        return
      }
      setPatientPreview(res.data)
    } finally {
      setLoadingPreviewId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Admin-Only Simulator Header */}
      <div className="premium-card border-indigo-200 bg-indigo-50/40 p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="premium-icon bg-indigo-100 text-indigo-700">
              <Store className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-900">
                Admin-Only Preview Simulator · Fictional Partner Stores
              </span>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A]">
                Partner Medical Store Dashboard
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Demonstrates external store acceptance, rejection, insufficient
                stock hopping, packing, and verified collection. No real
                external users or businesses are connected, and unnecessary
                patient clinical details are omitted.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select fictional partner medical store"
              value={overview.selected_store_id}
              onChange={(e) => switchStore(e.target.value)}
              className="premium-input border border-input bg-white px-3 py-2 text-xs font-semibold outline-none"
            >
              {overview.stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name} ({store.distance_km} km
                  {!store.is_active ? ' · INACTIVE' : ''})
                </option>
              ))}
            </select>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => router.refresh()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </div>

        {selectedStore && (
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-indigo-200/70 pt-3 text-xs text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[#0F766E]" />
              {selectedStore.address} ({selectedStore.distance_km} km
              straight-line est. from {overview.hospital_location.name})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-[#0F766E]" />
              {selectedStore.phone} ({selectedStore.contact_person})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#0F766E]" />
              {selectedStore.operating_hours}
            </span>
          </div>
        )}
      </div>

      {/* Store Overview KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Incoming Offers"
          value={overview.incoming_offers.length}
          icon={Timer}
          bg="bg-amber-100"
          color="text-amber-800"
          note="Awaiting response before timeout"
        />
        <StatCard
          label="Accepted / Packing / Ready"
          value={overview.active_accepted.length}
          icon={Package}
          bg="bg-sky-100"
          color="text-sky-700"
          note="Stock reserved at this store"
        />
        <StatCard
          label="Completed Collections"
          value={overview.completed_requests.length}
          icon={CheckCircle2}
          bg="bg-emerald-100"
          color="text-emerald-700"
          note="Verified external pickups"
        />
        <StatCard
          label="Store Inventory Items"
          value={selectedStore?.inventory.length ?? 0}
          icon={Boxes}
          bg="bg-teal-100"
          color="text-[#0F766E]"
          note="Fictional preview stock only"
        />
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* 1. Incoming Offers */}
      <section className="premium-card overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Incoming Emergency Offers ({overview.incoming_offers.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Only one store holds an active offer at a time. Accepting reserves
            store inventory immediately; rejecting or reporting insufficient
            stock automatically hops to the next nearest store.
          </p>
        </div>

        {overview.incoming_offers.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-muted-foreground">
            No pending incoming offers for{' '}
            <strong>{selectedStore?.name}</strong> right now. Switch stores
            above or create a Nearby Medical Store Pickup request in EMF.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {overview.incoming_offers.map((offer) => {
              const hasEnoughStock =
                offer.store_available_quantity >= offer.quantity_needed
              return (
                <div
                  key={offer.request_id}
                  className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/dashboard/pharmacist/emergency/${offer.request_id}`}
                        className="inline-flex items-center gap-1 font-mono font-bold text-[#0F766E] hover:underline"
                      >
                        {offer.request_reference}
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                        Hop #{offer.attempt_number}
                      </span>
                      <EmergencyPriorityBadge priority={offer.priority} />
                      <ItemCategoryBadge category={offer.item_category} />
                      {offer.requires_prescription && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          Rx Required
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-[#0F172A]">
                      {offer.item_name} — {offer.quantity_needed} {offer.unit}
                    </p>
                    {(offer.patient_name || offer.attendant_name) && (
                      <p className="text-xs text-slate-700">
                        {offer.patient_name && (
                          <span>
                            Patient:{' '}
                            <strong className="text-[#0F172A]">
                              {offer.patient_name}
                            </strong>
                          </span>
                        )}
                        {offer.patient_name && offer.attendant_name && ' · '}
                        {offer.attendant_name && (
                          <span>
                            Authorized Attendant:{' '}
                            <strong className="text-[#0F172A]">
                              {offer.attendant_name}
                            </strong>
                          </span>
                        )}
                      </p>
                    )}
                    <p className="text-muted-foreground">
                      Store unreserved stock:{' '}
                      <strong
                        className={
                          hasEnoughStock ? 'text-emerald-700' : 'text-[#DC2626]'
                        }
                      >
                        {offer.store_available_quantity} {offer.unit}
                      </strong>{' '}
                      · Server timer:{' '}
                      <strong className="tabular-nums text-amber-800">
                        {offer.remaining_response_seconds}s remaining
                      </strong>{' '}
                      (expires {formatPharmacyISTDateTime(offer.expires_at)} IST)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isPending || !hasEnoughStock}
                      onClick={() => handleRespond(offer.request_id, 'ACCEPT')}
                    >
                      {isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Confirm Stock &amp; Accept
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() =>
                        handleRespond(offer.request_id, 'INSUFFICIENT_STOCK')
                      }
                    >
                      Insufficient Stock
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={isPending}
                      onClick={() => handleRespond(offer.request_id, 'REJECT')}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* 2. Accepted / Packing / Ready for Pickup */}
      <section className="premium-card overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Accepted, Packing &amp; Ready-for-Pickup Orders (
            {overview.active_accepted.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Progress reserved orders through packing and verified collection.
            Collection deducts reserved external store stock once and never
            modifies hospital inventory.
          </p>
        </div>

        {overview.active_accepted.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-muted-foreground">
            No active accepted pickup orders at this store.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {overview.active_accepted.map((order) => (
              <div
                key={order.request_id}
                className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/dashboard/pharmacist/emergency/${order.request_id}`}
                      className="inline-flex items-center gap-1 font-mono font-bold text-[#0F766E] hover:underline"
                    >
                      {order.request_reference}
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                    <HoppingOperationalStatusBadge
                      status={order.operational_status}
                    />
                    <ItemCategoryBadge category={order.item_category} />
                    {order.requires_prescription &&
                      order.prescription_verified && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                          <ShieldCheck className="h-3 w-3" />
                          Prescription Verified
                        </span>
                      )}
                  </div>
                  <p className="text-sm font-bold text-[#0F172A]">
                    {order.item_name} — {order.quantity_needed} {order.unit}
                  </p>
                  {(order.patient_name || order.attendant_name) && (
                    <p className="text-slate-700">
                      {order.patient_name && (
                        <>
                          <span className="font-semibold">Patient:</span>{' '}
                          {order.patient_name}
                        </>
                      )}
                      {order.patient_name && order.attendant_name && ' · '}
                      {order.attendant_name && (
                        <>
                          <span className="font-semibold">Attendant:</span>{' '}
                          {order.attendant_name}
                        </>
                      )}
                    </p>
                  )}
                  <p className="text-muted-foreground">
                    Collection Ref:{' '}
                    <code className="font-mono font-semibold text-[#0F766E]">
                      {order.collection_reference}
                    </code>
                    {order.operational_status === 'READY_FOR_PICKUP' &&
                      order.otp_expires_at && (
                        <>
                          {' '}
                          · OTP expires{' '}
                          {formatPharmacyISTDateTime(order.otp_expires_at)} IST
                          {order.otp_attempts_remaining !== null &&
                            order.otp_max_attempts !== null && (
                              <>
                                {' '}
                                ({order.otp_attempts_remaining}/
                                {order.otp_max_attempts} attempts left)
                              </>
                            )}
                        </>
                      )}
                  </p>
                  {order.operational_status === 'READY_FOR_PICKUP' && (
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={loadingPreviewId === order.request_id}
                        onClick={() =>
                          handleOpenPatientPreview(order.request_id)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
                      >
                        {loadingPreviewId === order.request_id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Bell className="h-3 w-3" />
                        )}
                        Patient/Attendant Notification Preview (Admin Demo)
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {order.operational_status === 'ACCEPTED' && (
                    <div className="flex flex-wrap items-center gap-3">
                      {order.requires_prescription &&
                        !order.prescription_verified && (
                          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-amber-950">
                            <input
                              type="checkbox"
                              checked={Boolean(
                                rxVerifiedByReqId[order.request_id]
                              )}
                              onChange={(e) =>
                                setRxVerifiedByReqId((prev) => ({
                                  ...prev,
                                  [order.request_id]: e.target.checked,
                                }))
                              }
                              className="h-4 w-4 rounded accent-[#0F766E]"
                            />
                            Verify Prescription
                          </label>
                        )}
                      <Button
                        type="button"
                        size="sm"
                        disabled={isPending}
                        onClick={() =>
                          handlePackingAction(order, 'START_PACKING')
                        }
                      >
                        <Package className="h-3.5 w-3.5" />
                        Start Packing
                      </Button>
                    </div>
                  )}

                  {order.operational_status === 'PACKING' && (
                    <div className="flex flex-wrap items-center gap-3">
                      {order.requires_prescription &&
                        !order.prescription_verified && (
                          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-amber-950">
                            <input
                              type="checkbox"
                              checked={Boolean(
                                rxVerifiedByReqId[order.request_id]
                              )}
                              onChange={(e) =>
                                setRxVerifiedByReqId((prev) => ({
                                  ...prev,
                                  [order.request_id]: e.target.checked,
                                }))
                              }
                              className="h-4 w-4 rounded accent-[#0F766E]"
                            />
                            Verify Prescription (Required)
                          </label>
                        )}
                      <Button
                        type="button"
                        size="sm"
                        disabled={
                          isPending ||
                          (order.requires_prescription &&
                            !order.prescription_verified &&
                            !rxVerifiedByReqId[order.request_id])
                        }
                        onClick={() =>
                          handlePackingAction(order, 'MARK_READY_FOR_PICKUP')
                        }
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Mark Ready for Pickup
                      </Button>
                    </div>
                  )}

                  {order.operational_status === 'READY_FOR_PICKUP' && (() => {
                    const needsRxRecovery =
                      order.requires_prescription && !order.prescription_verified

                    if (needsRxRecovery) {
                      return (
                        <div className="flex flex-col items-end gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                          <p className="font-semibold">
                            Prescription verification pending for this preview
                            order
                          </p>
                          <p className="text-[11px] text-amber-900">
                            Record explicit partner pharmacist verification
                            before OTP collection can proceed.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isPending}
                            onClick={() =>
                              handlePackingAction(
                                order,
                                'RECORD_PRESCRIPTION_VERIFICATION'
                              )
                            }
                          >
                            {isPending ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5" />
                            )}
                            Record Prescription Verification
                          </Button>
                        </div>
                      )
                    }

                    const otpVal = otpInputByReqId[order.request_id] ?? ''
                    const isOtpFormatValid = /^\d{6}$/.test(otpVal)
                    const collectorType: PickupCollectorType =
                      collectorTypeByReqId[order.request_id] ?? 'PATIENT'
                    const defaultCollectorName =
                      collectorType === 'AUTHORIZED_ATTENDANT'
                        ? (order.attendant_name ?? '')
                        : (order.patient_name ?? '')
                    const collectorNameVal =
                      collectorNameByReqId[order.request_id] ??
                      defaultCollectorName
                    const isCollectorValid =
                      collectorType === 'PATIENT' ||
                      collectorNameVal.trim().length > 0
                    const canSubmitCollection =
                      !isPending &&
                      isOtpFormatValid &&
                      isCollectorValid &&
                      !order.otp_is_locked &&
                      !order.otp_is_expired

                    return (
                      <div className="flex flex-col items-end gap-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <select
                            aria-label="Collector type"
                            value={collectorType}
                            onChange={(e) => {
                              const nextType = e.target
                                .value as PickupCollectorType
                              setCollectorTypeByReqId((prev) => ({
                                ...prev,
                                [order.request_id]: nextType,
                              }))
                              setCollectorNameByReqId((prev) => ({
                                ...prev,
                                [order.request_id]:
                                  nextType === 'AUTHORIZED_ATTENDANT'
                                    ? (order.attendant_name ?? '')
                                    : (order.patient_name ?? ''),
                              }))
                            }}
                            className="premium-input border border-input bg-white px-2.5 py-1.5 text-xs font-medium outline-none"
                          >
                            <option value="PATIENT">Patient</option>
                            <option value="AUTHORIZED_ATTENDANT">
                              Authorized Attendant
                            </option>
                          </select>

                          <input
                            type="text"
                            aria-label="Collector name"
                            maxLength={120}
                            value={collectorNameVal}
                            onChange={(e) =>
                              setCollectorNameByReqId((prev) => ({
                                ...prev,
                                [order.request_id]: e.target.value,
                              }))
                            }
                            placeholder={
                              collectorType === 'AUTHORIZED_ATTENDANT'
                                ? 'Attendant name *'
                                : 'Patient name'
                            }
                            className="premium-input w-40 border border-input bg-white px-2.5 py-1.5 text-xs outline-none"
                          />

                          <div className="relative">
                            <label
                              htmlFor={`otp-${order.request_id}`}
                              className="sr-only"
                            >
                              6-digit Pickup OTP
                            </label>
                            <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                            <input
                              id={`otp-${order.request_id}`}
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              autoComplete="off"
                              disabled={
                                order.otp_is_locked || order.otp_is_expired
                              }
                              value={otpVal}
                              onChange={(e) => {
                                const digitsOnly = e.target.value
                                  .replace(/\D/g, '')
                                  .slice(0, 6)
                                setOtpInputByReqId((prev) => ({
                                  ...prev,
                                  [order.request_id]: digitsOnly,
                                }))
                              }}
                              placeholder="6-digit OTP"
                              className="premium-input w-32 border border-input bg-white py-1.5 pl-8 pr-2.5 font-mono text-xs font-semibold tracking-widest outline-none"
                            />
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            disabled={!canSubmitCollection}
                            onClick={() =>
                              handlePackingAction(order, 'COMPLETE_COLLECTION')
                            }
                          >
                            {isPending ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5" />
                            )}
                            Verify OTP &amp; Complete Collection
                          </Button>
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          OTP verifies pickup authorization; collector name is
                          recorded for audit only.
                        </p>
                      </div>
                    )
                  })()}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Completed Collections & Fictional Store Inventory */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="premium-card overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Completed Collections ({overview.completed_requests.length})
            </h2>
          </div>
          {overview.completed_requests.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-muted-foreground">
              No completed collections yet for this store.
            </div>
          ) : (
            <div className="divide-y divide-border text-xs">
              {overview.completed_requests.map((done) => (
                <div
                  key={done.request_id}
                  className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[#0F172A]">
                      {done.item_name} ({done.quantity_needed} {done.unit})
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {done.request_reference}
                      {done.requires_prescription &&
                        done.prescription_verified &&
                        ' · Prescription Verified'}
                    </p>
                    {(done.patient_name || done.attendant_name) && (
                      <p className="text-[11px] text-slate-700">
                        {done.patient_name && `Patient: ${done.patient_name}`}
                        {done.patient_name && done.attendant_name && ' · '}
                        {done.attendant_name &&
                          `Attendant: ${done.attendant_name}`}
                      </p>
                    )}
                    {done.collected_by_type && (
                      <p className="text-[11px] font-medium text-[#0F766E]">
                        Collected by:{' '}
                        {done.collected_by_type === 'AUTHORIZED_ATTENDANT'
                          ? 'Authorized Attendant'
                          : 'Patient'}
                        {done.collected_by_name
                          ? ` — ${done.collected_by_name}`
                          : ''}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] text-emerald-700">
                    {done.collected_at
                      ? `${formatPharmacyISTDateTime(done.collected_at)} IST`
                      : 'Collected'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="premium-card overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Fictional Store Inventory ({selectedStore?.inventory.length ?? 0})
            </h2>
            <p className="text-xs text-muted-foreground">
              Isolated external preview stock (available vs reserved). Never
              synced to hospital batches.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Item</th>
                  <th className="px-3 py-2.5 font-semibold text-right">
                    Available
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right">
                    Reserved
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right">
                    Unit Price
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(selectedStore?.inventory ?? []).map((item) => (
                  <tr key={item.item_key}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-[#0F172A]">
                        {item.item_name}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {item.category.replace('_', ' ')} · {item.unit}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-emerald-700">
                      {item.available_quantity}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-amber-800">
                      {item.reserved_quantity}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                      {formatINRCurrency(item.unit_price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Separate Fictional Patient/Attendant Notification Preview Modal (Admin Demo Only) */}
      {patientPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="patient-otp-preview-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-indigo-200 bg-card shadow-xl animate-enter">
            <div className="flex items-center justify-between border-b border-border bg-indigo-50/70 px-5 py-4">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-indigo-700" />
                <h2
                  id="patient-otp-preview-title"
                  className="text-sm font-bold text-[#0F172A]"
                >
                  Fictional Patient / Attendant Notification Preview
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPatientPreview(null)}
                className="rounded p-1 text-muted-foreground hover:bg-muted"
                aria-label="Close patient notification preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <p className="font-semibold">
                  Development Preview Only — No Real SMS, WhatsApp, or Email
                  Sent
                </p>
                <p className="mt-1 text-[11px] text-amber-900">
                  This separate patient-side preview is available only to
                  authorized admins for demonstrating pickup OTP verification.
                  The medical store dashboard does not receive or display this
                  OTP.
                </p>
              </div>

              <div className="space-y-1.5 rounded-xl border border-border bg-slate-50/70 p-4">
                <p className="font-bold text-[#0F172A]">
                  Order Ready for Collection —{' '}
                  <span className="font-mono text-[#0F766E]">
                    {patientPreview.collection_reference}
                  </span>
                </p>
                <p className="text-slate-700">
                  {patientPreview.item_name} ({patientPreview.quantity}{' '}
                  {patientPreview.unit})
                </p>
                <p className="text-muted-foreground">
                  Pickup at <strong>{patientPreview.store_name}</strong>,{' '}
                  {patientPreview.store_address} ({patientPreview.store_phone})
                </p>
                {patientPreview.attendant_name && (
                  <p className="text-muted-foreground">
                    Attendant: {patientPreview.attendant_name}
                  </p>
                )}
              </div>

              <div className="rounded-xl border-2 border-dashed border-[#0F766E]/40 bg-teal-50/60 p-4 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#0F766E]">
                  Patient / Attendant 6-Digit Pickup OTP
                </p>
                {patientPreview.preview_otp_code ? (
                  <p className="mt-1 font-mono text-3xl font-extrabold tracking-[0.25em] text-[#0F172A]">
                    {patientPreview.preview_otp_code}
                  </p>
                ) : (
                  <p className="mt-1 text-sm font-bold text-[#DC2626]">
                    {patientPreview.is_used
                      ? 'OTP Already Used (Order Collected)'
                      : patientPreview.is_locked
                        ? 'OTP Locked (Maximum Attempts Exceeded)'
                        : patientPreview.is_expired
                          ? 'OTP Expired'
                          : 'OTP Unavailable'}
                  </p>
                )}
                {patientPreview.otp_expires_at && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Valid until{' '}
                    {formatPharmacyISTDateTime(patientPreview.otp_expires_at)}{' '}
                    IST · {patientPreview.otp_attempts_remaining}/
                    {patientPreview.otp_max_attempts} attempts remaining
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPatientPreview(null)}
                >
                  Close Preview
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
