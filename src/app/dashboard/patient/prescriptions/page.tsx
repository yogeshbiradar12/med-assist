import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  Pill,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientPrescriptions } from '@/lib/patient-portal/queries'
import {
  getLivePatientPharmacyAndBillingData,
  type LivePatientPrescriptionView,
} from '@/lib/patient-portal/live-pharmacy-billing'
import { formatPortalISTDateTime } from '@/lib/patient-portal/utils'
import { formatPrescriptionCode } from '@/lib/prescriptions/utils'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import { PrescriptionStatusBadge } from '@/components/prescriptions/prescription-status-badge'
import { EncounterTypeBadge } from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Prescriptions',
}

type PageProps = {
  searchParams: Promise<{
    q?: string
    status?: string
  }>
}

const BASE_PATH = '/dashboard/patient/prescriptions'

export default function PatientPrescriptionsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading your prescriptions...
          </p>
        </div>
      }
    >
      <PatientPrescriptionsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function PatientPrescriptionsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''

  let data: Awaited<ReturnType<typeof getPatientPrescriptions>> | null = null
  let pharmacyPrescriptions: LivePatientPrescriptionView[] = []
  const liveByRxId = new Map<string, LivePatientPrescriptionView>()
  let errorMessage = ''

  try {
    const [rxData, liveData] = await Promise.all([
      getPatientPrescriptions({ search, status }),
      getLivePatientPharmacyAndBillingData().catch(() => ({
        prescriptions: [] as LivePatientPrescriptionView[],
        emfPickups: [],
        invoices: [],
      })),
    ])
    data = rxData
    for (const p of liveData.prescriptions) {
      liveByRxId.set(p.prescription_id, p)
    }
    const seenIds = new Set(rxData.prescriptions.map((r) => r.prescription_id))
    pharmacyPrescriptions = liveData.prescriptions.filter(
      (p) => !seenIds.has(p.prescription_id)
    )
  } catch {
    errorMessage =
      'Unable to load your prescriptions right now. Please refresh or contact hospital support.'
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/patient"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to my health portal
      </Link>

      {/* Page Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-emerald-50 text-emerald-700">
              <Pill className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                My Prescriptions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                View and print authorized prescriptions, dosages, and pharmacy
                dispensing status (IST).
              </p>
            </div>
          </div>

          {data?.linkedPatient && (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs">
              <p className="text-teal-800">Medical Record Number</p>
              <p className="font-mono text-sm font-bold text-teal-900">
                {data.linkedPatient.mrn}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="text-sm font-semibold text-red-800">
              Unable to load prescriptions
            </p>
            <p className="mt-1 text-xs text-red-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Unlinked Account State */}
      {data && !data.linkedPatient && (
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="your prescriptions"
        />
      )}

      {/* Linked Prescriptions Directory */}
      {data && data.linkedPatient && (
        <section className="premium-card overflow-hidden">
          <div className="border-b p-5">
            <form
              action={BASE_PATH}
              method="get"
              className="flex flex-col gap-3 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  aria-label="Search prescriptions"
                  defaultValue={data.filters.search}
                  maxLength={100}
                  placeholder="Search by doctor, department, or prescription ID..."
                  className="premium-input w-full py-2.5 pl-10 pr-4 text-sm"
                />
              </div>

              <select
                name="status"
                aria-label="Filter prescription status"
                defaultValue={data.filters.status}
                className="premium-input py-2.5 px-3 text-sm sm:w-44"
              >
                <option value="">All Statuses</option>
                <option value="PENDING">Pending Pharmacy</option>
                <option value="DISPENSED">Dispensed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>

              <button
                type="submit"
                className="premium-button inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs"
              >
                <Search className="h-4 w-4" />
                Filter
              </button>

              {(data.filters.search || data.filters.status) && (
                <Link
                  href={BASE_PATH}
                  className="premium-button-outline inline-flex items-center justify-center px-4 py-2.5 text-xs"
                >
                  Clear
                </Link>
              )}
            </form>
          </div>

          <div className="p-6">
            <p className="mb-4 text-xs text-muted-foreground">
              Showing {data.prescriptions.length} of {data.totalCount}{' '}
              {data.totalCount === 1 ? 'prescription' : 'prescriptions'}
            </p>

            {data.prescriptions.length === 0 &&
            pharmacyPrescriptions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-12 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  {data.filters.search || data.filters.status
                    ? 'No matching prescriptions'
                    : 'No prescriptions yet'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.filters.search || data.filters.status
                    ? 'Try clearing or adjusting your search filters.'
                    : 'Prescriptions issued by your doctor will appear here.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {pharmacyPrescriptions.map((rx) => (
                  <div
                    key={rx.prescription_id}
                    className="rounded-xl border border-teal-200 bg-teal-50/30 p-5 transition-colors hover:border-teal-300"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#0F172A]">
                            {formatPrescriptionCode(rx.prescription_id)}
                          </span>
                          <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
                            {rx.status}
                          </span>
                          {rx.collected_at ? (
                            <span className="rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                              Collected
                            </span>
                          ) : rx.otp_verified_at ? (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              OTP Verified · Awaiting Handover
                            </span>
                          ) : (
                            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                              {rx.packing_status.replace(/_/g, ' ')}
                            </span>
                          )}
                          {rx.invoice_status && (
                            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                              {rx.invoice_number ?? 'Invoice'}: {rx.invoice_status}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                            <Stethoscope className="h-3.5 w-3.5 text-teal-700" />
                            Dr. {rx.doctor_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                            Issued: {formatPortalISTDateTime(rx.created_at)} IST
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">
                          <strong>{rx.items.length}</strong>{' '}
                          {rx.items.length === 1 ? 'medicine' : 'medicines'}
                          {rx.dispensed_at
                            ? ` · Dispensed ${formatPortalISTDateTime(rx.dispensed_at)} IST`
                            : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {rx.invoice_id && (
                          <Link
                            href={`/dashboard/patient/invoices/${rx.invoice_id}`}
                            className="premium-button-outline inline-flex items-center gap-1.5 bg-white px-3 py-2 text-xs"
                          >
                            View / Print Receipt
                          </Link>
                        )}
                        <Link
                          href={`${BASE_PATH}/${rx.prescription_id}`}
                          className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
                        >
                          {rx.collected_at ? 'View Details' : 'View & Collection OTP'}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
                {data.prescriptions.map((rx) => {
                  const liveMeta = liveByRxId.get(rx.prescription_id)
                  return (
                  <div
                    key={rx.prescription_id}
                    className="rounded-xl border border-border bg-white p-5 transition-colors hover:border-teal-300"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-[#0F172A]">
                            {formatPrescriptionCode(rx.prescription_id)}
                          </span>
                          <PrescriptionStatusBadge status={rx.status} />
                          {liveMeta?.collected_at && (
                            <span className="rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                              Collected
                            </span>
                          )}
                          {liveMeta?.invoice_status && (
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                              {liveMeta.invoice_number ?? 'Invoice'}:{' '}
                              {liveMeta.invoice_status}
                            </span>
                          )}
                          <EncounterTypeBadge
                            type={rx.encounter_type}
                            compact
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                            <Stethoscope className="h-3.5 w-3.5 text-teal-700" />
                            Dr. {rx.doctor_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5 text-sky-700" />
                            {rx.department_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                            Issued: {formatPortalISTDateTime(rx.created_at)} IST
                          </span>
                        </div>

                        <p className="text-xs text-slate-700">
                          <strong>{rx.item_count}</strong>{' '}
                          {rx.item_count === 1 ? 'medicine' : 'medicines'} (
                          {rx.total_quantity} total units)
                          {rx.dispensed_at
                            ? ` · Dispensed ${formatPortalISTDateTime(rx.dispensed_at)} IST`
                            : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {liveMeta?.invoice_id && (
                          <Link
                            href={`/dashboard/patient/invoices/${liveMeta.invoice_id}`}
                            className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                          >
                            View / Print Receipt
                          </Link>
                        )}
                        <Link
                          href={`${BASE_PATH}/${rx.prescription_id}`}
                          className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
                        >
                          View &amp; Print
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <p className="text-xs text-[#0F766E]">
          Prescriptions are read-only and issued exclusively by authorized
          physicians. Visit the hospital pharmacy to collect pending
          prescriptions.
        </p>
      </div>
    </div>
  )
}
