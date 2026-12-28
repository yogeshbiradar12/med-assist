'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  CreditCard,
  FileText,
  KeyRound,
  MapPin,
  PackageCheck,
  Phone,
  Pill,
  Printer,
  RefreshCw,
  ShieldCheck,
  Siren,
  Stethoscope,
  UserCheck,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { StatCard } from '@/components/dashboard/shell'
import {
  InvoiceStatusBadge,
  PaymentMethodBadge,
} from '@/components/billing/billing-badges'
import {
  formatBillingISTDate,
  formatBillingISTDateTime,
  formatINR,
} from '@/lib/billing/utils'
import {
  HoppingOperationalStatusBadge,
  ItemCategoryBadge,
} from '@/components/pharmacy/emf-badges'
import { formatPharmacyISTDateTime } from '@/lib/pharmacy/utils'
import type { PreviewPackingStatus } from '@/lib/pharmacy/dispensing-types'
import type {
  PatientPortalSnapshot,
  PatientPortalTab,
  PreviewFictionalPatientOption,
} from '@/lib/patient-portal/types'

function PatientPackingBadge({ status }: { status: PreviewPackingStatus }) {
  const styles: Record<PreviewPackingStatus, { label: string; cls: string }> = {
    NEW_PRESCRIPTION: {
      label: 'Received',
      cls: 'border-slate-200 bg-slate-100 text-slate-700',
    },
    PACKING: {
      label: 'Packing',
      cls: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    },
    READY_FOR_COLLECTION: {
      label: 'Ready for Collection',
      cls: 'border-teal-200 bg-teal-50 text-[#0F766E]',
    },
    DISPENSED: {
      label: 'Dispensed',
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    },
  }
  const meta = styles[status]
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${meta.cls}`}
    >
      {meta.label}
    </span>
  )
}

export function PatientPortalWorkspace({
  snapshot,
  patients,
  initialTab = 'overview',
  isAdminSimulator = true,
  basePath = '/dashboard/admin/patient-portal-preview',
}: {
  snapshot: PatientPortalSnapshot
  patients: PreviewFictionalPatientOption[]
  initialTab?: PatientPortalTab
  isAdminSimulator?: boolean
  basePath?: string
}) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<PatientPortalTab>(initialTab)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  function switchPatient(patientId: string) {
    router.push(
      `${basePath}?patientId=${encodeURIComponent(patientId)}&tab=${activeTab}`
    )
  }

  function handleTabChange(nextTab: PatientPortalTab) {
    setActiveTab(nextTab)
  }

  async function handleCopyOtp(requestId: string, code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedId(requestId)
      setTimeout(() => {
        setCopiedId((prev) => (prev === requestId ? null : prev))
      }, 2500)
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  const tabs: {
    id: PatientPortalTab
    label: string
    count?: number
    icon: React.ComponentType<{ className?: string }>
  }[] = [
    {
      id: 'overview',
      label: 'Overview & Notifications',
      count: snapshot.notifications.length,
      icon: Bell,
    },
    {
      id: 'pharmacy',
      label: 'Pharmacy & Prescriptions',
      count: snapshot.prescriptions.length,
      icon: Pill,
    },
    {
      id: 'emergency',
      label: 'Emergency Pickup & OTP',
      count: snapshot.emergency_pickups.length,
      icon: Siren,
    },
    {
      id: 'invoices',
      label: 'Billing & Invoices',
      count: snapshot.invoices.length,
      icon: FileText,
    },
    {
      id: 'payments',
      label: 'Payment History',
      count: snapshot.payments.length,
      icon: CreditCard,
    },
  ]

  return (
    <div className="space-y-6">
      {/* Simulator vs Live Portal Header */}
      <div className="premium-card border-teal-200 bg-teal-50/30 p-6 space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="premium-icon bg-[#0F766E]/10 text-[#0F766E]">
              <UserCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              {isAdminSimulator && (
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-900">
                  Admin-Only Fictional Patient Portal Simulator · Not Live
                  Patient Data
                </span>
              )}
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A]">
                {snapshot.patient.full_name}
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                MRN:{' '}
                <code className="font-mono font-semibold text-[#0F766E]">
                  {snapshot.patient.mrn}
                </code>{' '}
                · Read-Only Patient Pharmacy, Emergency Pickup OTP, Invoices
                &amp; Payment History
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdminSimulator && patients.length > 0 && (
              <select
                aria-label="Select fictional preview patient"
                value={snapshot.patient.patient_id}
                onChange={(e) => switchPatient(e.target.value)}
                className="premium-input border border-input bg-white px-3 py-2 text-xs font-semibold outline-none"
              >
                {patients.map((p) => (
                  <option key={p.patient_id} value={p.patient_id}>
                    {p.full_name} ({p.mrn})
                  </option>
                ))}
              </select>
            )}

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

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Patient Portal Sections"
          className="flex flex-wrap gap-2 border-t border-teal-200/60 pt-4"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleTabChange(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-[#0F766E] bg-[#0F766E] text-white'
                    : 'border-border bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* ─── TAB 1: OVERVIEW & NOTIFICATIONS ──────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => handleTabChange('pharmacy')}
              className="text-left"
            >
              <StatCard
                label="Active Prescriptions"
                value={snapshot.active_prescriptions_count}
                icon={Pill}
                note={`${snapshot.ready_for_collection_count} ready at hospital counter`}
              />
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('emergency')}
              className="text-left"
            >
              <StatCard
                label="Active Emergency Pickups"
                value={snapshot.active_emergency_pickups_count}
                icon={Siren}
                bg="bg-red-100"
                color="text-[#DC2626]"
                note={`${snapshot.emergency_pickups.length} total external pickup requests`}
              />
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('invoices')}
              className="text-left"
            >
              <StatCard
                label="Outstanding Balance"
                value={formatINR(snapshot.billing_summary.outstanding_balance)}
                icon={FileText}
                bg="bg-amber-100"
                color="text-amber-800"
                note={`${snapshot.billing_summary.outstanding_invoices_count} unpaid / partial invoices`}
              />
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('payments')}
              className="text-left"
            >
              <StatCard
                label="Total Paid"
                value={formatINR(snapshot.billing_summary.total_paid)}
                icon={CreditCard}
                bg="bg-emerald-100"
                color="text-emerald-700"
                note={`${snapshot.payments.length} recorded payments`}
              />
            </button>
          </div>

          {/* Patient-Safe Preview Notifications */}
          <section className="premium-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Patient Notifications ({snapshot.notifications.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Fictional preview notifications derived from this
                  patient&apos;s own records only. No real SMS, WhatsApp, or
                  email messages are delivered.
                </p>
              </div>
              <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                Preview Notifications
              </span>
            </div>

            {snapshot.notifications.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-muted-foreground">
                No notifications for this patient yet.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {snapshot.notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className="flex flex-col gap-2 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#0F172A]">
                        {notif.title}
                      </p>
                      <p className="text-muted-foreground">{notif.body}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-[11px] text-muted-foreground">
                        {formatPharmacyISTDateTime(notif.created_at)} IST
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => handleTabChange(notif.tab)}
                      >
                        View
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ─── TAB 2: PHARMACY & PRESCRIPTIONS (READ-ONLY) ──────────────────── */}
      {activeTab === 'pharmacy' && (
        <div className="space-y-4">
          {snapshot.prescriptions.length === 0 ? (
            <div className="premium-card px-6 py-12 text-center text-sm text-muted-foreground">
              No prescriptions found for {snapshot.patient.full_name}.
            </div>
          ) : (
            snapshot.prescriptions.map((rx) => (
              <article
                key={rx.prescription_id}
                className="premium-card overflow-hidden p-5 space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono text-base font-bold text-[#0F172A]">
                        {rx.prescription_reference}
                      </h2>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          rx.status === 'DISPENSED'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : rx.status === 'CANCELLED'
                              ? 'border-slate-200 bg-slate-100 text-slate-600'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {rx.status}
                      </span>
                      <PatientPackingBadge status={rx.packing_status} />
                      {rx.hospital_collection_ready && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-teal-300 bg-teal-100 px-2.5 py-0.5 text-[10px] font-bold text-[#0F766E]">
                          <PackageCheck className="h-3 w-3" />
                          Ready for Hospital Collection
                        </span>
                      )}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <Stethoscope className="h-3.5 w-3.5 text-[#0F766E]" />
                        Dr. {rx.doctor_name} ({rx.department_name})
                      </span>
                      <span>
                        Issued: {formatPharmacyISTDateTime(rx.created_at)} IST
                      </span>
                      {rx.attendant_name && (
                        <span>Attendant: {rx.attendant_name}</span>
                      )}
                    </p>
                  </div>

                  {rx.dispensed_at && (
                    <p className="text-xs text-emerald-700">
                      Dispensed {formatPharmacyISTDateTime(rx.dispensed_at)} IST
                    </p>
                  )}
                </div>

                {/* Original Prescribed Medicines (Preserved Read-Only) */}
                <div className="divide-y divide-border rounded-xl border border-border bg-slate-50/40">
                  {rx.items.map((item) => (
                    <div
                      key={item.item_id}
                      className="flex flex-col gap-2 p-4 text-xs sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="space-y-1">
                        <p className="font-bold text-[#0F172A]">
                          {item.medicine_name}
                          {item.strength ? ` · ${item.strength}` : ''} (
                          {item.form})
                        </p>
                        <p className="text-slate-700">
                          <span className="font-semibold">Directions:</span>{' '}
                          {item.dosage} · {item.frequency} ·{' '}
                          {item.duration_days} days
                          {item.instructions ? ` — ${item.instructions}` : ''}
                        </p>
                        {item.approved_alternative_name && (
                          <p className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 font-semibold text-[#0F766E]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Approved Equivalent Dispensed:{' '}
                            {item.approved_alternative_name}
                          </p>
                        )}
                        {item.has_shortage && rx.status === 'PENDING' && (
                          <p className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Hospital pharmacy shortage ({item.shortage_quantity}{' '}
                            {item.unit})
                            {item.linked_emergency_status && (
                              <>
                                {' '}
                                · Emergency Pickup:{' '}
                                {item.linked_emergency_status.replaceAll(
                                  '_',
                                  ' '
                                )}
                              </>
                            )}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 font-bold tabular-nums text-[#0F172A]">
                        {item.quantity} {item.unit}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* ─── TAB 3: EMERGENCY MEDICINE PICKUP & AUTHORIZED OTP ────────────── */}
      {activeTab === 'emergency' && (
        <div className="space-y-4">
          {snapshot.emergency_pickups.length === 0 ? (
            <div className="premium-card px-6 py-12 text-center text-sm text-muted-foreground">
              No nearby medical store emergency pickups found for{' '}
              {snapshot.patient.full_name}. Create a linked Nearby Store Pickup
              request in EMF to see live tracking and pickup OTP here.
            </div>
          ) : (
            snapshot.emergency_pickups.map((pickup) => (
              <article
                key={pickup.emergency_request_id}
                className="premium-card overflow-hidden p-5 space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono text-base font-bold text-[#0F172A]">
                        {pickup.request_reference}
                      </h2>
                      <HoppingOperationalStatusBadge
                        status={pickup.operational_status}
                      />
                      <ItemCategoryBadge category={pickup.item_category} />
                    </div>
                    <p className="text-sm font-bold text-[#0F172A]">
                      {pickup.item_name} — {pickup.quantity} {pickup.unit}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Requested: {formatPharmacyISTDateTime(pickup.created_at)}{' '}
                      IST
                      {pickup.patient_name && (
                        <> · Patient: {pickup.patient_name}</>
                      )}
                      {pickup.attendant_name && (
                        <> · Authorized Attendant: {pickup.attendant_name}</>
                      )}
                    </p>
                  </div>

                  {pickup.collection_reference && (
                    <div className="text-xs sm:text-right">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Collection Ref
                      </p>
                      <p className="font-mono text-sm font-bold text-[#0F766E]">
                        {pickup.collection_reference}
                      </p>
                    </div>
                  )}
                </div>

                {/* Confirmed Partner Medical Store Info */}
                {pickup.accepted_store_name ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs space-y-1.5">
                    <p className="font-bold text-[#0F172A]">
                      Confirmed Partner Store: {pickup.accepted_store_name}
                    </p>
                    <p className="flex flex-wrap items-center gap-3 text-muted-foreground">
                      {pickup.store_address && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-[#0F766E]" />
                          {pickup.store_address}
                          {pickup.estimated_distance_km !== null &&
                            ` (${pickup.estimated_distance_km} km straight-line est. from hospital)`}
                        </span>
                      )}
                      {pickup.store_phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-[#0F766E]" />
                          {pickup.store_phone}
                        </span>
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs text-amber-900">
                    {pickup.operational_status === 'UNRESOLVED'
                      ? 'No nearby partner store within the search radius confirmed availability yet. Hospital pharmacy staff are coordinating escalation.'
                      : pickup.operational_status === 'CANCELLED'
                        ? 'This emergency pickup request was cancelled.'
                        : 'Searching nearby registered partner medical stores automatically (nearest first).'}
                  </div>
                )}

                {/* Authorized Patient-Side 6-Digit Pickup OTP */}
                {pickup.otp && (
                  <div className="rounded-xl border-2 border-dashed border-[#0F766E]/40 bg-teal-50/60 p-4 text-xs">
                    {pickup.operational_status === 'COLLECTED' ||
                    pickup.otp.is_used ? (
                      <div className="flex items-start gap-2.5 text-emerald-900">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                        <div>
                          <p className="font-bold">
                            Collection Completed Successfully
                          </p>
                          <p className="mt-0.5 text-emerald-800">
                            Collected
                            {pickup.collected_by_type && (
                              <>
                                {' '}
                                by{' '}
                                {pickup.collected_by_type ===
                                'AUTHORIZED_ATTENDANT'
                                  ? 'Authorized Attendant'
                                  : 'Patient'}
                                {pickup.collected_by_name
                                  ? ` (${pickup.collected_by_name})`
                                  : ''}
                              </>
                            )}
                            {pickup.collected_at
                              ? ` on ${formatPharmacyISTDateTime(pickup.collected_at)} IST`
                              : ''}
                            . Pickup OTP has been used and cleared.
                          </p>
                        </div>
                      </div>
                    ) : pickup.otp.is_locked ? (
                      <p className="font-semibold text-[#DC2626]">
                        Pickup OTP locked after {pickup.otp.max_attempts} failed
                        verification attempts. Contact pharmacy staff for
                        assistance.
                      </p>
                    ) : pickup.otp.is_expired ? (
                      <p className="font-semibold text-[#DC2626]">
                        Pickup OTP has expired. Contact pharmacy staff for
                        assistance.
                      </p>
                    ) : pickup.otp.code ? (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
                            <KeyRound className="h-3.5 w-3.5" />
                            Your 6-Digit Pickup OTP (Share Only at Store
                            Counter)
                          </p>
                          <p className="font-mono text-3xl font-extrabold tracking-[0.25em] text-[#0F172A]">
                            {pickup.otp.code}
                          </p>
                          {pickup.otp.expires_at && (
                            <p className="text-[11px] text-muted-foreground">
                              Expires:{' '}
                              {formatPharmacyISTDateTime(pickup.otp.expires_at)}{' '}
                              IST · {pickup.otp.attempts_remaining}/
                              {pickup.otp.max_attempts} verification attempts
                              remaining · Preview only (no SMS/WhatsApp/email
                              sent)
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleCopyOtp(
                              pickup.emergency_request_id,
                              pickup.otp!.code!
                            )
                          }
                        >
                          {copiedId === pickup.emergency_request_id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy OTP
                            </>
                          )}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* ─── TAB 4: BILLING DASHBOARD & INVOICES (READ-ONLY) ──────────────── */}
      {activeTab === 'invoices' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Invoices"
              value={snapshot.billing_summary.total_invoices}
              icon={ClipboardList}
              note={`${snapshot.billing_summary.paid_invoices_count} paid · ${snapshot.billing_summary.outstanding_invoices_count} outstanding`}
            />
            <StatCard
              label="Total Invoiced"
              value={formatINR(snapshot.billing_summary.total_invoiced)}
              icon={FileText}
              bg="bg-sky-100"
              color="text-sky-700"
              note="Exact paise-verified total"
            />
            <StatCard
              label="Total Paid"
              value={formatINR(snapshot.billing_summary.total_paid)}
              icon={CheckCircle2}
              bg="bg-emerald-100"
              color="text-emerald-700"
              note="Verified recorded payments"
            />
            <StatCard
              label="Outstanding Balance"
              value={formatINR(snapshot.billing_summary.outstanding_balance)}
              icon={CreditCard}
              bg="bg-amber-100"
              color="text-amber-800"
              note="Payable at hospital billing desk"
            />
          </div>

          <section className="premium-card overflow-hidden">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Hospital Invoices ({snapshot.invoices.length}) — Read-Only
              </h2>
              <p className="text-xs text-muted-foreground">
                Patients cannot modify invoices or mark payments completed. Open
                any invoice to view itemized charges or print a receipt.
              </p>
            </div>

            {snapshot.invoices.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-muted-foreground">
                No hospital invoices found for {snapshot.patient.full_name}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Invoice Ref</th>
                      <th className="px-4 py-3 font-semibold">Issued (IST)</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 text-right font-semibold">
                        Total
                      </th>
                      <th className="px-4 py-3 text-right font-semibold">
                        Paid
                      </th>
                      <th className="px-4 py-3 text-right font-semibold">
                        Balance
                      </th>
                      <th className="px-5 py-3 text-right font-semibold">
                        Receipt
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {snapshot.invoices.map((inv) => (
                      <tr key={inv.invoice_id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-mono font-bold text-[#0F172A]">
                          {inv.invoice_number}
                        </td>
                        <td className="px-4 py-3.5 text-muted-foreground">
                          {formatBillingISTDate(inv.issued_at)}
                        </td>
                        <td className="px-4 py-3.5">
                          <InvoiceStatusBadge status={inv.status} />
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-nums">
                          {formatINR(inv.total)}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-emerald-700">
                          {formatINR(inv.amount_paid)}
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right font-bold tabular-nums ${
                            inv.outstanding_balance > 0
                              ? 'text-[#DC2626]'
                              : 'text-emerald-700'
                          }`}
                        >
                          {formatINR(inv.outstanding_balance)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            href={`${basePath}/invoices/${inv.invoice_id}?patientId=${encodeURIComponent(snapshot.patient.patient_id)}`}
                            className="premium-button-outline inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px]"
                          >
                            <Printer className="h-3 w-3" />
                            View / Print
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ─── TAB 5: PAYMENT HISTORY (READ-ONLY) ───────────────────────────── */}
      {activeTab === 'payments' && (
        <section className="premium-card overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Payment History ({snapshot.payments.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Recorded hospital payments with printable receipt access. No
              online payment gateway is integrated.
            </p>
          </div>

          {snapshot.payments.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted-foreground">
              No recorded payments found for {snapshot.patient.full_name}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Payment Ref</th>
                    <th className="px-4 py-3 font-semibold">Invoice</th>
                    <th className="px-4 py-3 font-semibold">Date (IST)</th>
                    <th className="px-4 py-3 font-semibold">Method</th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Amount
                    </th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Receipt
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {snapshot.payments.map((pmt) => (
                    <tr key={pmt.payment_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-slate-700">
                        {pmt.reference_number ??
                          `PMT-${pmt.payment_id.slice(0, 8).toUpperCase()}`}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold text-[#0F766E]">
                        {pmt.invoice_number}
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground">
                        {formatBillingISTDateTime(pmt.paid_at)} IST
                      </td>
                      <td className="px-4 py-3.5">
                        <PaymentMethodBadge method={pmt.payment_method} />
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold tabular-nums text-emerald-700">
                        {formatINR(pmt.amount)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`${basePath}/invoices/${pmt.invoice_id}?patientId=${encodeURIComponent(snapshot.patient.patient_id)}`}
                          className="premium-button-outline inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px]"
                        >
                          <Printer className="h-3 w-3" />
                          Receipt
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
