import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  Pill,
  Search,
  ShieldAlert,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getDispensingQueuePageData } from '@/lib/pharmacy/queries'
import {
  formatPrescriptionCode,
  formatPrescriptionISTDateTime,
  PRESCRIPTION_STATUS_META,
  PRESCRIPTION_STATUSES,
} from '@/lib/prescriptions/utils'
import { StatCard } from '@/components/dashboard/shell'
import { PrescriptionStatusBadge } from '@/components/prescriptions/prescription-status-badge'
import { StockReadinessBadge } from '@/components/pharmacy/dispensing-badges'
import { PreviewModeBanner } from '@/components/pharmacy/pharmacy-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Prescription Dispensing Queue',
}

const ROUTE_PATH = '/dashboard/pharmacist/dispensing'

type PageProps = {
  searchParams: Promise<{
    q?: string
    status?: string
    date?: string
  }>
}

export default function PharmacistDispensingPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-28 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-72 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading prescription dispensing queue...
          </p>
        </div>
      }
    >
      <DispensingQueueContent searchParams={searchParams} />
    </Suspense>
  )
}

async function DispensingQueueContent({ searchParams }: PageProps) {
  await requirePageAuth(ROUTE_PATH)
  const params = await searchParams

  const result = await getDispensingQueuePageData({
    q: params.q,
    status: params.status,
    date: params.date,
  })

  const hasFilters = Boolean(
    result.filters.search ||
      result.filters.status !== 'all' ||
      result.filters.date
  )

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/pharmacist"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to pharmacy overview
      </Link>

      {result.status === 'unavailable' && (
        <div
          role="alert"
          className="premium-card border-amber-200 bg-amber-50/60 p-6"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-[#0F172A]">
                Prescription Dispensing Service Unavailable
              </h1>
              <p className="text-sm text-muted-foreground">{result.reason}</p>
              {result.isDevelopment && (
                <p className="rounded-lg border border-amber-200 bg-white/80 px-3 py-2 font-mono text-xs text-amber-950">
                  Local development preview: add{' '}
                  <strong>PHARMACY_MOCK_MODE=true</strong> to{' '}
                  <code>.env.local</code> and restart the dev server.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {result.status === 'error' && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Unable to load dispensing queue</p>
            <p className="mt-0.5 text-xs text-red-800">{result.message}</p>
          </div>
        </div>
      )}

      {result.status === 'ready' && (
        <>
          {result.mode === 'mock' && <PreviewModeBanner />}

          {/* Header */}
          <div className="premium-card p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <div className="premium-icon bg-[#0F766E]/10 text-[#0F766E]">
                  <Pill className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
                    Prescription Dispensing Queue
                  </h1>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Review issued prescriptions, verify FEFO batch allocation,
                    and evaluate verified generic alternatives for shortages.
                  </p>
                </div>
              </div>

              <Link
                href="/dashboard/pharmacist/inventory"
                className="premium-button-outline inline-flex items-center gap-1.5 self-start px-3.5 py-2 text-xs sm:self-auto"
              >
                Open Inventory Workspace
              </Link>
            </div>
          </div>

          {/* KPI Summary Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Pending Queue"
              value={result.summary.pending_prescriptions}
              icon={Clock}
              bg="bg-amber-100"
              color="text-amber-700"
              note={`${result.summary.total_prescriptions} total prescriptions`}
            />
            <StatCard
              label="Ready to Dispense"
              value={result.summary.ready_to_dispense_count}
              icon={CheckCircle2}
              bg="bg-emerald-100"
              color="text-emerald-700"
              note="Full non-expired stock available"
            />
            <StatCard
              label="With Stock Shortage"
              value={result.summary.shortage_prescriptions_count}
              icon={AlertTriangle}
              bg="bg-red-100"
              color="text-[#DC2626]"
              note="Check alternatives or escalate"
            />
            <StatCard
              label="Dispensed"
              value={result.summary.dispensed_prescriptions}
              icon={Pill}
              note={`${result.summary.cancelled_prescriptions} cancelled`}
            />
          </div>

          {/* Filters & Queue Table */}
          <div className="premium-card overflow-hidden">
            <div className="border-b border-border p-5">
              <form action={ROUTE_PATH} method="get" className="space-y-3">
                <div className="grid gap-3 md:grid-cols-12">
                  <div className="relative md:col-span-6">
                    <label htmlFor="rx-search" className="sr-only">
                      Search by patient name, MRN, or prescription reference
                    </label>
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      id="rx-search"
                      type="search"
                      name="q"
                      defaultValue={result.filters.search}
                      maxLength={100}
                      placeholder="Search patient name, MRN, prescription code, or doctor..."
                      className="premium-input w-full border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label htmlFor="rx-status" className="sr-only">
                      Filter by prescription status
                    </label>
                    <select
                      id="rx-status"
                      name="status"
                      defaultValue={
                        result.filters.status === 'all'
                          ? ''
                          : result.filters.status
                      }
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    >
                      <option value="">All Statuses</option>
                      {PRESCRIPTION_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {PRESCRIPTION_STATUS_META[st].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label htmlFor="rx-date" className="sr-only">
                      Filter by prescription date (IST)
                    </label>
                    <input
                      id="rx-date"
                      type="date"
                      name="date"
                      defaultValue={result.filters.date}
                      aria-label="Filter by prescription date (IST)"
                      className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      <Filter className="h-3.5 w-3.5" />
                      Apply Filters
                    </button>
                    {hasFilters && (
                      <Link
                        href={ROUTE_PATH}
                        className="premium-button-outline inline-flex items-center px-3.5 py-2 text-xs"
                      >
                        Clear Filters
                      </Link>
                    )}
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Showing{' '}
                    <span className="font-semibold text-foreground">
                      {result.prescriptions.length}
                    </span>{' '}
                    {result.prescriptions.length === 1
                      ? 'prescription'
                      : 'prescriptions'}
                  </p>
                </div>
              </form>
            </div>

            {result.prescriptions.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
                  <Pill className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  No prescriptions found
                </h2>
                <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
                  {hasFilters
                    ? 'No prescriptions match your current search, status, or date filter.'
                    : 'Issued prescriptions awaiting pharmacy review will appear here.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-slate-50/90 text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-5 py-3.5 font-semibold">
                        Patient
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Prescription &amp; Date (IST)
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Prescribing Doctor
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Items
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Stock Availability
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3.5 text-right font-semibold"
                      >
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {result.prescriptions.map((rx) => (
                      <tr
                        key={rx.prescription_id}
                        className="align-top transition-colors hover:bg-slate-50/70"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-start gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-[#0F766E]">
                              <UserRound className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-[#0F172A]">
                                {rx.patient_name}
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                                {rx.patient_mrn} · ID:{' '}
                                {rx.patient_id.slice(0, 8).toUpperCase()}
                              </p>
                              {rx.attendant_name && (
                                <p className="mt-0.5 text-[11px] text-slate-600">
                                  Authorized Attendant: {rx.attendant_name}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs">
                          <p className="font-mono font-medium text-slate-700">
                            {formatPrescriptionCode(rx.prescription_id)}
                          </p>
                          <p className="mt-1 inline-flex items-center gap-1 text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            {formatPrescriptionISTDateTime(rx.created_at)} IST
                          </p>
                        </td>

                        <td className="px-4 py-4 text-xs">
                          <p className="font-medium text-[#0F172A]">
                            Dr. {rx.doctor_name}
                          </p>
                          <p className="mt-0.5 text-muted-foreground">
                            {rx.department_name}
                          </p>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs">
                          <p className="font-semibold tabular-nums text-[#0F172A]">
                            {rx.item_count}{' '}
                            {rx.item_count === 1 ? 'medicine' : 'medicines'}
                          </p>
                          <p className="mt-0.5 tabular-nums text-muted-foreground">
                            {rx.total_quantity} total units
                          </p>
                        </td>

                        <td className="px-4 py-4">
                          <PrescriptionStatusBadge status={rx.status} />
                        </td>

                        <td className="px-4 py-4">
                          <StockReadinessBadge readiness={rx.stock_readiness} />
                          {rx.has_substitution_audit && (
                            <p className="mt-1 text-[11px] font-medium text-[#0F766E]">
                              Approved substitution audited
                            </p>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-5 py-4 text-right">
                          <Link
                            href={`/dashboard/pharmacist/dispensing/${rx.prescription_id}`}
                            className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Review Prescription
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
