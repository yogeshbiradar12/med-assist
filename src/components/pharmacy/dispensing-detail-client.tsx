'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  PackageCheck,
  Pill,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Stethoscope,
  UserRound,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  completePrescriptionPackingAction,
  dispensePrescriptionAction,
  startPrescriptionPackingAction,
} from '@/lib/pharmacy/actions'
import type {
  DispenseSubstitutionSelectionInput,
  DispensingPrescriptionDetail,
} from '@/lib/pharmacy/dispensing-types'
import {
  formatINRCurrency,
  formatPharmacyISTDate,
  formatPharmacyISTDateTime,
} from '@/lib/pharmacy/utils'
import {
  formatPrescriptionCode,
  formatPrescriptionISTDateTime,
} from '@/lib/prescriptions/utils'
import { PrescriptionStatusBadge } from '@/components/prescriptions/prescription-status-badge'
import { PackingStatusBadge, StockReadinessBadge } from './dispensing-badges'

type ItemSubstitutionDraft = {
  alternativeMedicineId: string
  approvalReference: string
  pharmacistVerified: boolean
  reason: string
}

export function DispensingDetailClient({
  detail,
}: {
  detail: DispensingPrescriptionDetail
}) {
  const router = useRouter()
  const [isDispensing, startDispenseTransition] = useTransition()

  // Never auto-select alternatives: pharmacist must explicitly opt in + verify
  const [drafts, setDrafts] = useState<Record<string, ItemSubstitutionDraft>>(
    {}
  )
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const { prescription, items, substitution_audits, billing_handoff } = detail
  const isPending = prescription.status === 'PENDING'

  function handlePackingAction(action: 'start' | 'complete') {
    setFeedback(null)
    startDispenseTransition(async () => {
      const res =
        action === 'start'
          ? await startPrescriptionPackingAction(prescription.prescription_id)
          : await completePrescriptionPackingAction(prescription.prescription_id)

      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.error ?? 'Unable to update packing status.',
        })
        return
      }

      setFeedback({
        type: 'success',
        message:
          action === 'start'
            ? 'Packing started (no stock deducted). Inspect FEFO batches and mark ready or dispense.'
            : 'Marked Ready for Collection (no stock deducted yet). Confirm Complete Dispensing to finalize stock deduction.',
      })
      router.refresh()
    })
  }

  function selectAlternative(
    itemId: string,
    alternativeMedicineId: string,
    approvalReference: string
  ) {
    setFeedback(null)
    setDrafts((prev) => {
      const existing = prev[itemId]
      if (existing?.alternativeMedicineId === alternativeMedicineId) {
        const next = { ...prev }
        delete next[itemId]
        return next
      }
      return {
        ...prev,
        [itemId]: {
          alternativeMedicineId,
          approvalReference,
          pharmacistVerified: false,
          reason:
            existing?.reason ||
            'Original brand unavailable; dispensing prescriber-approved equivalent formulation.',
        },
      }
    })
  }

  function updateDraft(
    itemId: string,
    patch: Partial<ItemSubstitutionDraft>
  ) {
    setFeedback(null)
    setDrafts((prev) => {
      const current = prev[itemId]
      if (!current) return prev
      return {
        ...prev,
        [itemId]: { ...current, ...patch },
      }
    })
  }

  // All-or-nothing check: every item must either have full original FEFO stock
  // OR have an explicitly selected, verified, pre-authorized alternative.
  const canSubmitDispense =
    isPending &&
    items.length > 0 &&
    items.every((item) => {
      if (item.fefo_plan.is_fulfilled) return true
      const draft = drafts[item.item_id]
      if (!draft) return false
      return (
        Boolean(draft.alternativeMedicineId) &&
        Boolean(draft.approvalReference) &&
        draft.pharmacistVerified &&
        draft.reason.trim().length >= 5
      )
    })

  function handleDispense() {
    if (!canSubmitDispense) return
    setFeedback(null)

    const substitutions: DispenseSubstitutionSelectionInput[] = []
    for (const item of items) {
      if (!item.fefo_plan.is_fulfilled) {
        const draft = drafts[item.item_id]
        if (draft) {
          substitutions.push({
            prescription_item_id: item.item_id,
            alternative_medicine_id: draft.alternativeMedicineId,
            pharmacist_verified: draft.pharmacistVerified,
            approval_reference: draft.approvalReference,
            substitution_reason: draft.reason.trim(),
          })
        }
      }
    }

    startDispenseTransition(async () => {
      const result = await dispensePrescriptionAction({
        prescription_id: prescription.prescription_id,
        substitutions,
      })

      if (!result.success) {
        setFeedback({
          type: 'error',
          message:
            result.error ??
            'Unable to dispense prescription. No stock or status was modified.',
        })
        return
      }

      setDrafts({})
      setFeedback({
        type: 'success',
        message: `Prescription ${formatPrescriptionCode(prescription.prescription_id)} dispensed atomically. Inventory batches, stock ledger, and billing handoff updated.`,
      })
      router.refresh()
    })
  }

  return (
    <div className="space-y-5">
      {/* Header Summary Card */}
      <div className="premium-card p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-bold text-[#0F172A]">
                {formatPrescriptionCode(prescription.prescription_id)}
              </h1>
              <PrescriptionStatusBadge status={prescription.status} />
              <StockReadinessBadge readiness={detail.stock_readiness} />
              <PackingStatusBadge status={detail.packing_status} />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Issued {formatPrescriptionISTDateTime(prescription.created_at)}{' '}
              IST · {prescription.encounter_type} Encounter
              {prescription.dispensed_at && (
                <>
                  {' '}
                  · Dispensed{' '}
                  {formatPharmacyISTDateTime(prescription.dispensed_at)} IST
                  {prescription.dispensed_by_name
                    ? ` by ${prescription.dispensed_by_name}`
                    : ''}
                </>
              )}
            </p>
          </div>

          {isPending && (
            <div className="flex flex-wrap items-center gap-2">
              {detail.packing_status === 'NEW_PRESCRIPTION' && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isDispensing}
                  onClick={() => handlePackingAction('start')}
                >
                  <PackageCheck className="h-4 w-4" />
                  Start Packing
                </Button>
              )}
              {detail.packing_status === 'PACKING' && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isDispensing}
                  onClick={() => handlePackingAction('complete')}
                >
                  <PackageCheck className="h-4 w-4" />
                  Mark Ready for Collection
                </Button>
              )}
              <Button
                type="button"
                disabled={!canSubmitDispense || isDispensing}
                onClick={handleDispense}
              >
                {isDispensing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="h-4 w-4" />
                    Confirm Complete Dispensing
                  </>
                )}
              </Button>
            </div>
          )}
        </div>

        {/* Patient & Prescriber Details */}
        <div className="mt-5 grid gap-4 border-t border-border pt-4 md:grid-cols-2">
          <div className="flex items-start gap-3 rounded-xl border border-border bg-slate-50/70 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-[#0F766E]">
              <UserRound className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-[#0F172A]">
                {prescription.patient_name}
              </p>
              <p className="mt-0.5 font-mono text-muted-foreground">
                {prescription.patient_mrn} · ID:{' '}
                {prescription.patient_id.slice(0, 8).toUpperCase()} ·{' '}
                {prescription.patient_gender} · DOB{' '}
                {formatPharmacyISTDate(prescription.patient_date_of_birth)}
              </p>
              {detail.attendant_name && (
                <p className="mt-1 text-slate-700">
                  <span className="font-semibold">Attendant:</span>{' '}
                  {detail.attendant_name}
                </p>
              )}
              {prescription.patient_allergies && (
                <p className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-[#DC2626]">
                  <AlertTriangle className="h-3 w-3" />
                  Allergies: {prescription.patient_allergies}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-border bg-slate-50/70 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <Stethoscope className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-[#0F172A]">
                Dr. {prescription.doctor_name}
              </p>
              <p className="mt-0.5 text-muted-foreground">
                {prescription.department_name}
                {prescription.doctor_specialization
                  ? ` · ${prescription.doctor_specialization}`
                  : ''}
              </p>
              {prescription.notes && (
                <p className="mt-1.5 text-slate-700">
                  <span className="font-semibold">Clinical Notes:</span>{' '}
                  {prescription.notes}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Ready for Collection → Prominent Complete Dispensing Callout */}
      {isPending && detail.packing_status === 'READY_FOR_COLLECTION' && (
        <div className="flex flex-col gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-teal-950">
            <p className="font-semibold">
              Medicines Packed &amp; Ready — Complete Dispensing Required
            </p>
            <p className="mt-0.5 text-teal-800">
              Confirm Complete Dispensing to deduct FEFO stock once and send the
              order to Billing for invoice generation.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={!canSubmitDispense || isDispensing}
            onClick={handleDispense}
            className="shrink-0"
          >
            {isDispensing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <ClipboardCheck className="h-4 w-4" />
                Confirm Complete Dispensing
              </>
            )}
          </Button>
        </div>
      )}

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
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Prescribed Items & FEFO Allocation / Alternative Finder */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Prescribed Medicines ({items.length})
          </h2>
          {isPending && (
            <span className="text-xs text-muted-foreground">
              FEFO batch allocation · Expired batches excluded
            </span>
          )}
        </div>

        {items.map((item) => {
          const draft = drafts[item.item_id]
          const selectedAlt = draft
            ? item.alternatives.find(
                (a) => a.alternative_medicine_id === draft.alternativeMedicineId
              )
            : null

          return (
            <div
              key={item.item_id}
              className="premium-card overflow-hidden p-5 space-y-4"
            >
              {/* Item Header */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F766E]/10 text-[#0F766E]">
                    <Pill className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#0F172A]">
                      {item.medicine_name}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Generic: {item.generic_name ?? '—'}
                      {item.brand ? ` · Brand: ${item.brand}` : ''} ·{' '}
                      {item.strength ?? '—'} · {item.form}
                    </p>
                    <p className="mt-1 text-xs text-slate-700">
                      <span className="font-semibold">Regimen:</span>{' '}
                      {item.dosage} · {item.frequency} · {item.duration_days}{' '}
                      days
                      {item.instructions ? ` — ${item.instructions}` : ''}
                    </p>
                  </div>
                </div>

                {/* Quantity & Usable Stock Summary */}
                <div className="flex flex-wrap gap-3 text-xs sm:text-right">
                  <div className="rounded-xl border border-border bg-slate-50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Prescribed
                    </p>
                    <p className="mt-0.5 text-sm font-bold tabular-nums text-[#0F172A]">
                      {item.quantity} {item.unit}
                    </p>
                  </div>

                  {isPending && (
                    <div
                      className={`rounded-xl border px-3 py-2 ${
                        item.shortage_quantity > 0
                          ? 'border-red-200 bg-red-50'
                          : 'border-emerald-200 bg-emerald-50'
                      }`}
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Usable Stock
                      </p>
                      <p
                        className={`mt-0.5 text-sm font-bold tabular-nums ${
                          item.shortage_quantity > 0
                            ? 'text-[#DC2626]'
                            : 'text-emerald-700'
                        }`}
                      >
                        {item.available_usable_stock} {item.unit}
                      </p>
                      {item.shortage_quantity > 0 && (
                        <p className="text-[11px] font-semibold text-[#DC2626]">
                          Shortage: {item.shortage_quantity}
                        </p>
                      )}
                      {item.expired_stock > 0 && (
                        <p className="text-[10px] text-red-700">
                          ({item.expired_stock} expired excluded)
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* FEFO Batch Allocation Table (Original Medicine) */}
              {isPending && item.fefo_plan.slices.length > 0 && (
                <div className="rounded-xl border border-border bg-slate-50/50 p-3.5">
                  <p className="mb-2 text-xs font-semibold text-[#0F172A]">
                    FEFO Batch Allocation Plan ({item.medicine_name})
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border text-muted-foreground">
                        <tr>
                          <th className="py-1.5 pr-3 font-medium">Batch</th>
                          <th className="py-1.5 pr-3 font-medium">
                            Expiry (IST)
                          </th>
                          <th className="py-1.5 pr-3 font-medium">Available</th>
                          <th className="py-1.5 pr-3 font-medium">Allocated</th>
                          <th className="py-1.5 pr-3 font-medium">Remaining</th>
                          <th className="py-1.5 text-right font-medium">
                            Unit Price
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {item.fefo_plan.slices.map((slice) => (
                          <tr key={slice.batch_id}>
                            <td className="py-1.5 pr-3 font-mono font-semibold text-[#0F172A]">
                              {slice.batch_number}
                            </td>
                            <td className="py-1.5 pr-3">
                              {formatPharmacyISTDate(slice.expiry_date)}
                            </td>
                            <td className="py-1.5 pr-3 tabular-nums">
                              {slice.available_before}
                            </td>
                            <td className="py-1.5 pr-3 font-bold tabular-nums text-[#0F766E]">
                              {slice.allocated_quantity}
                            </td>
                            <td className="py-1.5 pr-3 tabular-nums">
                              {slice.remaining_after}
                            </td>
                            <td className="py-1.5 text-right tabular-nums">
                              {formatINRCurrency(slice.selling_price)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* SMART MEDICINE ALTERNATIVE FINDER (WHEN SHORTAGE EXISTS) */}
              {isPending &&
                item.shortage_quantity > 0 &&
                item.alternatives.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles
                          className="h-4 w-4 text-amber-700"
                          aria-hidden="true"
                        />
                        <p className="text-xs font-bold text-amber-950">
                          Potential Generic Alternative(s) — Professional
                          Verification &amp; Prescriber Approval Required
                        </p>
                      </div>
                      <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                        Verified Equivalent Formulation
                      </span>
                    </div>

                    <p className="text-xs text-amber-900">
                      Never auto-selected. Review verified formulation match and
                      prescriber authorization before substituting for{' '}
                      <strong>{item.medicine_name}</strong>.
                    </p>

                    {item.alternatives.map((alt) => {
                      const isSelected =
                        draft?.alternativeMedicineId ===
                        alt.alternative_medicine_id
                      const hasApproval = Boolean(
                        alt.preview_prescriber_approval
                      )

                      return (
                        <div
                          key={alt.alternative_medicine_id}
                          className={`rounded-xl border bg-white p-4 space-y-3 ${
                            isSelected
                              ? 'border-[#0F766E] ring-1 ring-[#0F766E]'
                              : 'border-amber-200'
                          }`}
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <p className="text-sm font-bold text-[#0F172A]">
                                {alt.alternative_medicine_name}
                                {alt.alternative_brand
                                  ? ` (${alt.alternative_brand})`
                                  : ''}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Alternative for: {alt.original_medicine_name} ·
                                Usable Stock:{' '}
                                <strong className="text-emerald-700">
                                  {alt.available_usable_quantity}{' '}
                                  {alt.alternative_unit}
                                </strong>{' '}
                                (Required: {alt.required_quantity})
                                {alt.unit_selling_price !== null &&
                                  ` · Selling Price: ${formatINRCurrency(alt.unit_selling_price)}`}
                              </p>
                              <p className="mt-1 text-xs text-slate-700">
                                {alt.reason}
                              </p>
                            </div>

                            {hasApproval ? (
                              <Button
                                type="button"
                                size="sm"
                                variant={isSelected ? 'default' : 'outline'}
                                onClick={() =>
                                  selectAlternative(
                                    item.item_id,
                                    alt.alternative_medicine_id,
                                    alt.preview_prescriber_approval!
                                      .approval_reference
                                  )
                                }
                              >
                                {isSelected
                                  ? 'Selected for Substitution'
                                  : 'Select Approved Alternative'}
                              </Button>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#DC2626]">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Prescriber Approval Required
                              </span>
                            )}
                          </div>

                          {/* Verified Matching Formulation Attributes */}
                          <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-[11px] sm:grid-cols-3">
                            <div>
                              <span className="text-muted-foreground">
                                Active Ingredient:
                              </span>{' '}
                              <strong className="text-[#0F172A]">
                                {alt.matching_formulation.active_ingredients
                                  .map((i) => `${i.ingredient} ${i.strength}`)
                                  .join(' + ')}
                              </strong>
                            </div>
                            <div>
                              <span className="text-muted-foreground">
                                Form &amp; Route:
                              </span>{' '}
                              <strong className="text-[#0F172A]">
                                {alt.matching_formulation.dosage_form} ·{' '}
                                {alt.matching_formulation.administration_route}
                              </strong>
                            </div>
                            <div>
                              <span className="text-muted-foreground">
                                Release &amp; Unit:
                              </span>{' '}
                              <strong className="text-[#0F172A]">
                                {alt.matching_formulation.release_mechanism} ·{' '}
                                {alt.matching_formulation.dispensing_unit}
                              </strong>
                            </div>
                          </div>

                          {/* Approval Status Notice */}
                          {alt.preview_prescriber_approval ? (
                            <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-950">
                              <p className="flex items-center gap-1.5 font-semibold text-[#0F766E]">
                                <ShieldCheck className="h-4 w-4" />
                                Preview-Only Pre-Authorized Prescriber Approval (
                                {
                                  alt.preview_prescriber_approval
                                    .approval_reference
                                }
                                )
                              </p>
                              <p className="mt-0.5 text-[11px] text-teal-900">
                                {alt.preview_prescriber_approval.prescriber_name}{' '}
                                — {alt.preview_prescriber_approval.notes}
                              </p>
                            </div>
                          ) : (
                            <div className="rounded-lg border border-red-200 bg-red-50/60 p-3 text-xs text-red-900">
                              <p className="font-semibold">
                                Substitution Blocked — No Prescriber Approval on
                                File
                              </p>
                              <p className="mt-0.5 text-[11px] text-red-800">
                                Pharmacist verification alone does not authorize
                                brand substitution. Obtain prescriber approval
                                before dispensing this alternative.
                              </p>
                            </div>
                          )}

                          {/* Pharmacist Verification & Reason (only when selected + pre-authorized) */}
                          {isSelected && selectedAlt && draft && (
                            <div className="space-y-3 border-t border-border pt-3">
                              <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                                <input
                                  type="checkbox"
                                  checked={draft.pharmacistVerified}
                                  onChange={(e) =>
                                    updateDraft(item.item_id, {
                                      pharmacistVerified: e.target.checked,
                                    })
                                  }
                                  className="mt-0.5 h-4 w-4 rounded border-input accent-[#0F766E]"
                                />
                                <span>
                                  <strong className="text-[#0F172A]">
                                    Pharmacist Professional Verification:
                                  </strong>{' '}
                                  I have verified the active ingredient,
                                  strength, dosage form, route, release
                                  mechanism, and non-expired FEFO batch for{' '}
                                  <strong>
                                    {selectedAlt.alternative_medicine_name}
                                  </strong>
                                  . (Separate from prescriber approval{' '}
                                  <code className="font-mono">
                                    {draft.approvalReference}
                                  </code>
                                  .)
                                </span>
                              </label>

                              <div>
                                <label
                                  htmlFor={`sub-reason-${item.item_id}`}
                                  className="mb-1 block text-xs font-semibold text-[#0F172A]"
                                >
                                  Substitution Audit Reason *
                                </label>
                                <input
                                  id={`sub-reason-${item.item_id}`}
                                  type="text"
                                  maxLength={500}
                                  value={draft.reason}
                                  onChange={(e) =>
                                    updateDraft(item.item_id, {
                                      reason: e.target.value,
                                    })
                                  }
                                  className="premium-input w-full border border-input bg-background px-3 py-2 text-xs outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

              {/* EMERGENCY MEDICINE FINDER ESCALATION NOTICE (NO ALTERNATIVE) */}
              {isPending && item.needs_emf_escalation && (
                <div
                  role="alert"
                  className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <ShieldAlert
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-bold text-[#DC2626]">
                        Stock Shortage — {item.shortage_quantity} {item.unit}{' '}
                        Needed ({item.medicine_name})
                      </p>
                      <p className="mt-1 text-red-800">
                        No verified generic alternative with sufficient stock is
                        available. Escalate via{' '}
                        <strong>Nearby Store Pickup</strong> (external partner
                        collection; hospital stock unchanged) or{' '}
                        <strong>Hospital Procurement</strong> (restock hospital
                        inventory to dispense here).
                      </p>
                    </div>
                  </div>

                  {item.active_emergency_request_id ? (
                    <Link
                      href={`/dashboard/pharmacist/emergency/${item.active_emergency_request_id}`}
                      className="premium-button inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
                    >
                      <Siren className="h-3.5 w-3.5" />
                      View Active EMF Request
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link
                        href={`/dashboard/pharmacist/emergency?action=create&mode=NEARBY_STORE_PICKUP&medicineId=${encodeURIComponent(item.medicine_id)}&qty=${item.shortage_quantity}&rxId=${encodeURIComponent(prescription.prescription_id)}&rxItemId=${encodeURIComponent(item.item_id)}`}
                        className="premium-button-emergency inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                      >
                        <Siren className="h-3.5 w-3.5" />
                        Nearby Store Pickup (EMF)
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href={`/dashboard/pharmacist/emergency?action=create&mode=HOSPITAL_PROCUREMENT&medicineId=${encodeURIComponent(item.medicine_id)}&qty=${item.shortage_quantity}&rxId=${encodeURIComponent(prescription.prescription_id)}&rxItemId=${encodeURIComponent(item.item_id)}`}
                        className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                      >
                        Hospital Procurement
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {/* Completed Substitution Audit Badge (if already dispensed with substitution) */}
              {item.substitution_audit && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 text-xs text-teal-950">
                  <p className="font-semibold text-[#0F766E]">
                    Dispensed via Approved Generic Substitution
                  </p>
                  <p className="mt-1">
                    Original Prescribed:{' '}
                    <strong>{item.substitution_audit.original_medicine_name}</strong>{' '}
                    → Actual Dispensed:{' '}
                    <strong>
                      {item.substitution_audit.actual_dispensed_medicine_name}
                    </strong>{' '}
                    ({item.substitution_audit.quantity} {item.unit})
                  </p>
                  <p className="mt-0.5 text-[11px] text-teal-900">
                    Approval Ref:{' '}
                    <code className="font-mono">
                      {item.substitution_audit.approval_reference}
                    </code>{' '}
                    ({item.substitution_audit.approval_status}) · Reason:{' '}
                    {item.substitution_audit.substitution_reason}
                  </p>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Preview-Only Substitution Audit Trail */}
      {substitution_audits.length > 0 && (
        <section className="premium-card overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Substitution Audit Trail (Preview-Only Record)
            </h2>
            <p className="text-xs text-muted-foreground">
              Original prescription items remain unmodified; actual dispensed
              medicines and batch allocations are recorded below.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 font-semibold">Original → Dispensed</th>
                  <th className="px-4 py-3 font-semibold">Batches</th>
                  <th className="px-4 py-3 font-semibold">Approval Ref</th>
                  <th className="px-4 py-3 font-semibold">Pharmacist</th>
                  <th className="px-5 py-3 text-right font-semibold">
                    Timestamp (IST)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {substitution_audits.map((audit) => (
                  <tr key={audit.id}>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-[#0F172A]">
                        {audit.original_medicine_name} →{' '}
                        <span className="text-[#0F766E]">
                          {audit.actual_dispensed_medicine_name}
                        </span>
                      </p>
                      <p className="text-muted-foreground">
                        {audit.substitution_reason}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {audit.allocated_batches
                        .map((b) => `${b.batch_number} (×${b.quantity})`)
                        .join(', ')}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {audit.approval_reference}
                    </td>
                    <td className="px-4 py-3">{audit.pharmacist_actor_name}</td>
                    <td className="px-5 py-3 text-right text-muted-foreground">
                      {formatPharmacyISTDateTime(audit.timestamp)} IST
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Read-Only Billing Handoff Contract Preview */}
      {billing_handoff && (
        <section className="premium-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <Receipt className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Billing Handoff Contract (Read-Only)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Source Reference:{' '}
                  <code className="font-mono">
                    {billing_handoff.source_reference}
                  </code>{' '}
                  · Uses actual dispensed medicines &amp; batch selling prices
                </p>
              </div>
            </div>
            <p className="text-sm font-bold tabular-nums text-[#0F766E]">
              Est. Total: {formatINRCurrency(billing_handoff.estimated_total)}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 font-semibold">
                    Actual Dispensed Medicine
                  </th>
                  <th className="px-4 py-3 font-semibold">Batch</th>
                  <th className="px-4 py-3 font-semibold">Qty</th>
                  <th className="px-4 py-3 font-semibold">Unit Price</th>
                  <th className="px-5 py-3 text-right font-semibold">
                    Line Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {billing_handoff.items.map((line) => (
                  <tr key={line.source_line_reference}>
                    <td className="px-5 py-3 font-semibold text-[#0F172A]">
                      {line.actual_dispensed_medicine_name}
                      {line.is_substituted && (
                        <span className="ml-2 rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                          Substituted
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono">{line.batch_number}</td>
                    <td className="px-4 py-3 tabular-nums">{line.quantity}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatINRCurrency(line.unit_selling_price)}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums">
                      {formatINRCurrency(line.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
