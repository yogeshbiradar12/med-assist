import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Eye,
  Filter,
  Pill,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPrescriptions } from '@/lib/prescriptions/queries'
import {
  formatPrescriptionCode,
  formatPrescriptionISTDateTime,
  PRESCRIPTION_STATUS_META,
  PRESCRIPTION_STATUSES,
} from '@/lib/prescriptions/utils'
import { PrescriptionStatusBadge } from '@/components/prescriptions/prescription-status-badge'
import { EncounterTypeBadge } from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Prescriptions',
}

const BASE_PATH = '/dashboard/doctor/prescriptions'

type PageProps = {
  searchParams: Promise<{
    q?: string
    status?: string
  }>
}

export default function DoctorPrescriptionsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-24 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading prescriptions...
          </p>
        </div>
      }
    >
      <DoctorPrescriptionsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function DoctorPrescriptionsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : ''

  let data: Awaited<ReturnType<typeof getPrescriptions>> | null = null
  let errorMessage = ''

  try {
    data = await getPrescriptions({ search, status })
  } catch {
    errorMessage =
      'Unable to load prescriptions right now. Ensure migration 026 is applied and refresh.'
  }

  const prescriptions = data?.prescriptions ?? []
  const stats = data?.stats
  const canIssue = data?.canIssue ?? user.profile.role === 'DOCTOR'
  const hasFilters = Boolean(search || status)

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/doctor"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to clinical overview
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
                Prescriptions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Dr. {user.profile.full_name} · Manage issued clinical
                prescriptions linked to your consultations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/doctor/encounters"
              className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Stethoscope className="h-3.5 w-3.5" />
              Encounters
            </Link>
            {canIssue && (
              <Link
                href="/dashboard/doctor/prescriptions/new"
                className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Prescription
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Admin Read-Only Notice */}
      {!canIssue && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <div>
            <p className="text-sm font-semibold text-teal-900">
              Administrator Read-Only Prescription Overview
            </p>
            <p className="mt-0.5 text-xs text-teal-800">
              Viewing hospital prescriptions across authorized clinical records.
              Only authorized doctor accounts can issue new prescriptions.
            </p>
          </div>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Total Prescriptions
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#0F172A]">
            {stats ? stats.totalPrescriptions : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {stats ? `${stats.prescriptionsToday} issued today (IST)` : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Pending Dispensing
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
            {stats ? stats.pendingPrescriptions : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Queued for hospital pharmacy
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Dispensed
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
            {stats ? stats.dispensedPrescriptions : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Completed by pharmacy
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {canIssue ? 'Open Encounters Ready' : 'Cancelled'}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-teal-700">
            {stats
              ? canIssue
                ? stats.openEncountersAvailable
                : stats.cancelledPrescriptions
              : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {canIssue
              ? 'Eligible for new prescriptions'
              : 'Cancelled prescriptions'}
          </p>
        </div>
      </div>

      {/* Filters & Prescription Directory */}
      <div className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-8">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  defaultValue={search}
                  maxLength={100}
                  placeholder="Search patient name, MRN, prescription ID, or notes..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-4">
                <select
                  name="status"
                  defaultValue={status}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Statuses</option>
                  {PRESCRIPTION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {PRESCRIPTION_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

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
                  href={BASE_PATH}
                  className="premium-button-outline inline-flex items-center px-3.5 py-2 text-xs"
                >
                  Clear Filters
                </Link>
              )}
            </div>
          </form>
        </div>

        {/* Error State */}
        {errorMessage && (
          <div
            role="alert"
            className="m-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Empty State */}
        {data && prescriptions.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Pill className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              No prescriptions found
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'No prescriptions match your current search or status filter.'
                : 'Prescriptions issued during your clinical consultations will appear here.'}
            </p>
            {canIssue && !hasFilters && (
              <Link
                href="/dashboard/doctor/prescriptions/new"
                className="premium-button mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Create First Prescription
              </Link>
            )}
          </div>
        )}

        {/* Directory Table */}
        {data && prescriptions.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Prescription
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Patient
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Consultation
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Medicines
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-medium">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {prescriptions.map((rx) => (
                  <tr
                    key={rx.prescription_id}
                    className="align-top transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-4 text-xs">
                      <p className="font-mono font-semibold text-[#0F172A]">
                        {formatPrescriptionCode(rx.prescription_id)}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {formatPrescriptionISTDateTime(rx.created_at)} IST
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex items-start gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                          <UserRound className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#0F172A]">
                            {rx.patient_name}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {rx.patient_mrn}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <EncounterTypeBadge type={rx.encounter_type} compact />
                        <Link
                          href={`/dashboard/doctor/encounters/${rx.encounter_id}`}
                          className="font-mono text-[11px] font-medium text-brand-primary hover:underline"
                        >
                          {rx.encounter_id.slice(0, 8).toUpperCase()}
                        </Link>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Dr. {rx.doctor_name} · {rx.department_name}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-xs">
                      <p className="font-semibold tabular-nums text-[#0F172A]">
                        {rx.item_count}{' '}
                        {rx.item_count === 1 ? 'medicine' : 'medicines'}
                      </p>
                      <p className="mt-0.5 tabular-nums text-muted-foreground">
                        {rx.total_quantity} total units
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <PrescriptionStatusBadge status={rx.status} />
                    </td>

                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/dashboard/doctor/prescriptions/${rx.prescription_id}`}
                        className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
