'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Package,
  Phone,
  Radar,
  RefreshCw,
  ShieldAlert,
  Store,
  Timer,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  expandEmergencySearchRadiusAction,
  reconcileEmergencyTimeoutAction,
  simulateEmergencyOfferTimeoutAction,
} from '@/lib/pharmacy/actions'
import type { EmergencyRequestDetail } from '@/lib/pharmacy/emf-types'
import { formatPharmacyISTDateTime } from '@/lib/pharmacy/utils'
import {
  AttemptResultBadge,
  FulfillmentModeBadge,
  HoppingOperationalStatusBadge,
  ItemCategoryBadge,
} from './emf-badges'

export function EmfHoppingDetailPanel({
  request,
  canOpenPartnerSimulator,
}: {
  request: EmergencyRequestDetail
  canOpenPartnerSimulator: boolean
}) {
  const router = useRouter()
  const hopping = request.hopping
  const [isPending, startTransition] = useTransition()
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)
  const [nowMs, setNowMs] = useState<number | null>(null)

  const isAwaitingStore =
    hopping?.operational_status === 'AWAITING_STORE_RESPONSE' &&
    Boolean(hopping.current_offer_expires_at)

  // Visual countdown only — server clock remains authoritative via reconcileEmergencyTimeoutAction
  useEffect(() => {
    if (!isAwaitingStore) return

    const timer = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)

    return () => clearInterval(timer)
  }, [isAwaitingStore])

  const displaySeconds =
    isAwaitingStore && hopping?.current_offer_expires_at
      ? nowMs === null
        ? hopping.remaining_response_seconds
        : Math.max(
            0,
            Math.ceil((Date.parse(hopping.current_offer_expires_at) - nowMs) / 1000)
          )
      : null

  if (!hopping) return null

  function handleReconcileRefresh() {
    setFeedback(null)
    startTransition(async () => {
      const res = await reconcileEmergencyTimeoutAction(request.id)
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to check offer status.',
        })
        return
      }
      if (res.data && res.data.transitioned > 0) {
        setFeedback({
          type: 'success',
          message:
            'Expired store offer detected on server clock — automatically hopped to the next nearest eligible store.',
        })
      } else {
        setFeedback({
          type: 'success',
          message: 'Synced with authoritative server state.',
        })
      }
      router.refresh()
    })
  }

  function handleSimulateTimeout() {
    setFeedback(null)
    startTransition(async () => {
      const res = await simulateEmergencyOfferTimeoutAction(request.id)
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to simulate timeout.',
        })
        return
      }
      const nextStore = res.data?.hopping?.current_store_name
      setFeedback({
        type: 'success',
        message: nextStore
          ? `Simulated offer timeout — automatically hopped to next nearest store: ${nextStore}.`
          : 'Simulated offer timeout — all eligible stores within the current radius have been attempted.',
      })
      router.refresh()
    })
  }

  function handleExpandRadius() {
    setFeedback(null)
    startTransition(async () => {
      const res = await expandEmergencySearchRadiusAction({
        request_id: request.id,
      })
      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to expand search radius.',
        })
        return
      }
      const nextStore = res.data?.hopping?.current_store_name
      setFeedback({
        type: 'success',
        message: nextStore
          ? `Expanded search radius to ${res.data?.hopping?.search_radius_km} km — automatically dispatched to ${nextStore}.`
          : `Expanded search radius to ${res.data?.hopping?.search_radius_km} km, but no additional unattempted stores were found.`,
      })
      router.refresh()
    })
  }

  const targetSimulatorStoreId =
    hopping.accepted_store_id ?? hopping.current_store_id ?? ''

  return (
    <div className="space-y-6">
      {/* Mode & Inventory Isolation Notice */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-950">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FulfillmentModeBadge mode={hopping.fulfillment_mode} />
              <ItemCategoryBadge category={hopping.item_category} />
              <HoppingOperationalStatusBadge
                status={hopping.operational_status}
              />
              {hopping.requires_prescription && (
                <span className="rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  Rx Verification Required at Pickup
                </span>
              )}
            </div>
            <p className="text-sky-900">
              External partner store pickup{' '}
              <strong>never modifies hospital inventory</strong>, does{' '}
              <strong>not generate a hospital medicine invoice</strong>, and
              does <strong>not</strong> mark the hospital prescription as
              hospital-dispensed. Distances are estimated straight-line
              geographic distances (Haversine), not driving distance or travel
              time.
            </p>
          </div>

          {canOpenPartnerSimulator && (
            <Link
              href={
                targetSimulatorStoreId
                  ? `/dashboard/admin/partner-stores?storeId=${encodeURIComponent(targetSimulatorStoreId)}`
                  : '/dashboard/admin/partner-stores'
              }
              className="premium-button inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Store className="h-3.5 w-3.5" />
              Open Partner Store Simulator
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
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

      {/* Active Offer Status Card (Awaiting Store Response) */}
      {hopping.operational_status === 'AWAITING_STORE_RESPONSE' &&
        hopping.current_store_name && (
          <section className="premium-card border-amber-200 bg-amber-50/40 p-5 space-y-4">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <Radar className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                    Active Offer — Hop #{hopping.attempts.length} (One Store at
                    a Time)
                  </p>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Contacting {hopping.current_store_name}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Estimated straight-line distance:{' '}
                    <strong className="text-[#0F172A]">
                      {hopping.current_store_distance_km} km
                    </strong>{' '}
                    · Search radius: {hopping.search_radius_km} km · Timeout
                    window: {hopping.response_timeout_seconds}s
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold tabular-nums text-amber-900">
                  <Timer className="h-4 w-4 text-amber-700" />
                  {displaySeconds !== null ? `${displaySeconds}s left` : '—'}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={handleReconcileRefresh}
                >
                  {isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Sync / Check Timeout
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isPending}
                  onClick={handleSimulateTimeout}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Simulate Timeout (Preview)
                </Button>
              </div>
            </div>

            <p className="text-[11px] text-amber-900/90">
              Server clock is authoritative. If the store does not respond
              before expiry, refreshing or polling automatically advances to the
              next nearest unattempted partner store. For time-critical clinical
              emergencies, do not delay urgent patient care while awaiting
              sequential store routing.
            </p>
          </section>
        )}

      {/* Unresolved Shortage & Expanded-Radius Search */}
      {hopping.operational_status === 'UNRESOLVED' && (
        <section
          role="alert"
          className="premium-card border-red-200 bg-red-50/70 p-5 space-y-3"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
              <div>
                <h2 className="text-sm font-bold text-[#DC2626]">
                  All Eligible Partner Stores Within {hopping.search_radius_km}{' '}
                  km Exhausted
                </h2>
                <p className="mt-1 text-xs text-red-900">
                  {hopping.attempts.length} partner store
                  {hopping.attempts.length === 1 ? '' : 's'} attempted without
                  acceptance. Escalate immediately to clinical staff, consider
                  Hospital Procurement, or expand the search radius to contact
                  farther unattempted stores.
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="emergency"
              size="sm"
              disabled={isPending}
              onClick={handleExpandRadius}
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Compass className="h-3.5 w-3.5" />
              )}
              Expand Radius to {Math.max(hopping.search_radius_km + 5, 12)} km
            </Button>
          </div>
        </section>
      )}

      {/* Accepted Store & Patient/Attendant Pickup Handoff Card */}
      {hopping.pickup_handoff && (
        <section className="premium-card border-emerald-200 bg-emerald-50/40 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                Accepted Partner Store &amp; Patient Pickup Handoff (Phase 08
                Contract)
              </p>
              <h2 className="mt-0.5 text-base font-bold text-[#0F172A]">
                {hopping.pickup_handoff.accepted_store_name}
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[#0F766E]" />
                  {hopping.pickup_handoff.store_address} (
                  {hopping.pickup_handoff.estimated_distance_km} km est.
                  straight-line)
                </span>
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-[#0F766E]" />
                  {hopping.pickup_handoff.store_phone}
                </span>
              </p>
            </div>

            <div className="text-right text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Collection Reference (Non-Clinical)
              </p>
              <p className="font-mono text-sm font-bold text-[#0F766E]">
                {hopping.pickup_handoff.collection_reference}
              </p>
              {hopping.operational_status === 'READY_FOR_PICKUP' && (
                <p className="mt-1 text-[11px] font-medium text-amber-900">
                  6-digit pickup OTP issued to patient/attendant preview only
                </p>
              )}
            </div>
          </div>

          {/* Packing Progress Bar */}
          <div className="grid gap-2 sm:grid-cols-4 text-xs">
            {(
              [
                { key: 'ACCEPTED', label: '1. Store Accepted & Reserved' },
                { key: 'PACKING', label: '2. Packing at Store' },
                { key: 'READY_FOR_PICKUP', label: '3. Ready for Pickup' },
                { key: 'COLLECTED', label: '4. Verified Collection' },
              ] as const
            ).map((step, idx) => {
              const order = [
                'ACCEPTED',
                'PACKING',
                'READY_FOR_PICKUP',
                'COLLECTED',
              ]
              const currentIdx = order.indexOf(hopping.operational_status)
              const done = currentIdx >= idx
              return (
                <div
                  key={step.key}
                  className={`rounded-lg border px-3 py-2 font-medium ${
                    done
                      ? 'border-emerald-300 bg-emerald-100/70 text-emerald-950'
                      : 'border-border bg-white/80 text-muted-foreground'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <Package className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    {step.label}
                  </span>
                </div>
              )
            })}
          </div>

          {(hopping.pickup_handoff.patient_name ||
            hopping.pickup_handoff.attendant_name ||
            hopping.pickup_handoff.collected_by_type) && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
              {hopping.pickup_handoff.patient_name && (
                <span>
                  <span className="font-semibold">Patient:</span>{' '}
                  {hopping.pickup_handoff.patient_name}
                </span>
              )}
              {hopping.pickup_handoff.attendant_name && (
                <span>
                  <span className="font-semibold">Attendant:</span>{' '}
                  {hopping.pickup_handoff.attendant_name}
                </span>
              )}
              {hopping.pickup_handoff.collected_by_type && (
                <span className="font-medium text-[#0F766E]">
                  Collected by:{' '}
                  {hopping.pickup_handoff.collected_by_type ===
                  'AUTHORIZED_ATTENDANT'
                    ? 'Authorized Attendant'
                    : 'Patient'}
                  {hopping.pickup_handoff.collected_by_name
                    ? ` — ${hopping.pickup_handoff.collected_by_name}`
                    : ''}
                </span>
              )}
            </div>
          )}

          {hopping.pickup_handoff.ready_notification && (
            <div className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-white/90 p-3.5 text-xs text-teal-950">
              <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
              <div>
                <p className="font-semibold text-[#0F766E]">
                  {hopping.pickup_handoff.ready_notification.title} (Preview
                  In-App Notification — No Real SMS/WhatsApp/Email Sent)
                </p>
                <p className="mt-0.5 text-slate-700">
                  {hopping.pickup_handoff.ready_notification.body}
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Chronological Store Hopping Timeline */}
      <section className="premium-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Nearest-First Automatic Hopping Timeline ({hopping.attempts.length}{' '}
              {hopping.attempts.length === 1 ? 'Store' : 'Stores'} Attempted)
            </h2>
            <p className="text-xs text-muted-foreground">
              Deterministic nearest-first Haversine routing within{' '}
              {hopping.search_radius_km} km. Never repeats an attempted store;
              stops immediately upon acceptance.
            </p>
          </div>
          <AlertTriangle
            className="h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
        </div>

        {hopping.attempts.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-muted-foreground">
            No eligible active partner stores were found within{' '}
            {hopping.search_radius_km} km.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {hopping.attempts.map((attempt) => (
              <div
                key={attempt.id}
                className={`flex flex-col gap-2 px-5 py-4 text-xs sm:flex-row sm:items-start sm:justify-between ${
                  attempt.result === 'ACCEPTED'
                    ? 'bg-emerald-50/40'
                    : attempt.result === 'PENDING_RESPONSE'
                      ? 'bg-amber-50/40'
                      : ''
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F172A]">
                      Hop #{attempt.attempt_number}
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {attempt.store_name}
                    </span>
                    <span className="text-muted-foreground">
                      · {attempt.distance_km} km (Haversine est.)
                    </span>
                    <AttemptResultBadge result={attempt.result} />
                  </div>
                  {attempt.reason && (
                    <p className="text-muted-foreground">{attempt.reason}</p>
                  )}
                </div>

                <div className="shrink-0 space-y-0.5 text-right text-[11px] text-muted-foreground">
                  <p>Offered: {formatPharmacyISTDateTime(attempt.offered_at)} IST</p>
                  <p>Expires: {formatPharmacyISTDateTime(attempt.expires_at)} IST</p>
                  {attempt.responded_at && (
                    <p className="font-medium text-slate-700">
                      Responded: {formatPharmacyISTDateTime(attempt.responded_at)} IST
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
