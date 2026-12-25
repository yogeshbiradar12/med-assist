import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  FlaskConical,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientLabReports } from '@/lib/patient-portal/queries'
import { formatPortalISTDateTime } from '@/lib/patient-portal/utils'
import { formatLabOrderCode } from '@/lib/laboratory/utils'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import { EncounterTypeBadge } from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Laboratory Reports',
}

type PageProps = {
  searchParams: Promise<{
    q?: string
  }>
}

const BASE_PATH = '/dashboard/patient/lab-reports'

export default function PatientLabReportsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading your laboratory reports...
          </p>
        </div>
      }
    >
      <PatientLabReportsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function PatientLabReportsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams
  const search = typeof params.q === 'string' ? params.q.trim() : ''

  let data: Awaited<ReturnType<typeof getPatientLabReports>> | null = null
  let errorMessage = ''

  try {
    data = await getPatientLabReports({ search })
  } catch {
    errorMessage =
      'Unable to load your laboratory reports right now. Please refresh or contact hospital support.'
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
            <div className="premium-icon bg-blue-50 text-blue-700">
              <FlaskConical className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                My Laboratory Reports
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                View and print finalized diagnostic test reports verified by
                MED ASSIST laboratory staff (IST).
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
              Unable to load laboratory reports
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
          contextLabel="your finalized laboratory reports"
        />
      )}

      {/* Linked Finalized Lab Reports */}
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
                  aria-label="Search laboratory reports"
                  defaultValue={data.filters.search}
                  maxLength={100}
                  placeholder="Search by test name, ordering doctor, department, or order ID..."
                  className="premium-input w-full py-2.5 pl-10 pr-4 text-sm"
                />
              </div>

              <button
                type="submit"
                className="premium-button inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs"
              >
                <Search className="h-4 w-4" />
                Search
              </button>

              {data.filters.search && (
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
              Showing {data.reports.length} of {data.totalCount} finalized{' '}
              {data.totalCount === 1 ? 'report' : 'reports'}
            </p>

            {data.reports.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-12 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  {data.filters.search
                    ? 'No matching laboratory reports'
                    : 'No finalized laboratory reports available yet'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.filters.search
                    ? 'Try adjusting or clearing your search query.'
                    : 'Only finalized reports from completed consultations are released here. Pending or in-progress tests will appear automatically once verified by laboratory staff.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {data.reports.map((report) => (
                  <div
                    key={report.lab_order_id}
                    className="rounded-xl border border-border bg-white p-5 transition-colors hover:border-teal-300"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-[#0F172A]">
                            {formatLabOrderCode(report.lab_order_id)}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            Finalized ({report.finalized_count}/{report.test_count})
                          </span>
                          <EncounterTypeBadge
                            type={report.encounter_type}
                            compact
                          />
                          {report.critical_count > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-800">
                              <AlertTriangle className="h-3 w-3" />
                              Critical Flagged — Follow Up With Doctor
                            </span>
                          )}
                        </div>

                        <p className="text-sm font-semibold text-[#0F172A]">
                          {report.test_names}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Stethoscope className="h-3.5 w-3.5 text-teal-700" />
                            Ordered by Dr. {report.doctor_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5 text-sky-700" />
                            {report.department_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                            Ordered: {formatPortalISTDateTime(report.ordered_at)}{' '}
                            IST
                          </span>
                        </div>
                      </div>

                      <Link
                        href={`${BASE_PATH}/${report.lab_order_id}`}
                        className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
                      >
                        View Report
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Release Policy & Clinical Disclaimer */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <div>
          <p className="text-sm font-semibold text-[#0F766E]">
            Laboratory report release policy
          </p>
          <p className="mt-0.5 text-xs text-[#0F766E]/80">
            Pending and draft laboratory results are never displayed in the
            patient portal. Only finalized results verified by authorized
            laboratory staff appear here. Please discuss all results with your
            attending physician for clinical interpretation.
          </p>
        </div>
      </div>
    </div>
  )
}
