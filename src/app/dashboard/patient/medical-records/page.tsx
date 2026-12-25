import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientMedicalRecords } from '@/lib/patient-portal/queries'
import { formatPortalISTDateTime } from '@/lib/patient-portal/utils'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import {
  EncounterStatusBadge,
  EncounterTypeBadge,
} from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Medical Records',
}

type PageProps = {
  searchParams: Promise<{
    q?: string
    type?: string
  }>
}

const BASE_PATH = '/dashboard/patient/medical-records'

export default function PatientMedicalRecordsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading your consultation records...
          </p>
        </div>
      }
    >
      <PatientMedicalRecordsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function PatientMedicalRecordsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const type = typeof params.type === 'string' ? params.type.trim() : ''

  let data: Awaited<ReturnType<typeof getPatientMedicalRecords>> | null = null
  let errorMessage = ''

  try {
    data = await getPatientMedicalRecords({ search, type })
  } catch {
    errorMessage =
      'Unable to load your medical consultation history right now. Please refresh or contact hospital support.'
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
            <div className="premium-icon bg-indigo-50 text-indigo-700">
              <Stethoscope className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Medical Records &amp; Consultations
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Completed OPD and IPD consultations, authorized diagnoses,
                treatment plans, and linked reports (IST).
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
              Unable to load medical records
            </p>
            <p className="mt-1 text-xs text-red-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Unlinked Patient Notice */}
      {data && !data.linkedPatient && (
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="your completed consultation records"
        />
      )}

      {/* Linked Records List */}
      {data && data.linkedPatient && (
        <section className="premium-card overflow-hidden">
          {/* Search & Type Filter */}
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
                  aria-label="Search consultations"
                  defaultValue={data.filters.search}
                  maxLength={100}
                  placeholder="Search by doctor, department, complaint, or diagnosis..."
                  className="premium-input w-full py-2.5 pl-10 pr-4 text-sm"
                />
              </div>

              <select
                name="type"
                aria-label="Filter consultation type"
                defaultValue={data.filters.type}
                className="premium-input py-2.5 px-3 text-sm sm:w-44"
              >
                <option value="">All Visit Types</option>
                <option value="OPD">OPD Visits</option>
                <option value="IPD">IPD Visits</option>
              </select>

              <button
                type="submit"
                className="premium-button inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs"
              >
                <Search className="h-4 w-4" />
                Filter
              </button>

              {(data.filters.search || data.filters.type) && (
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
            <div className="mb-4 flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Showing {data.records.length} of {data.totalCount} completed{' '}
                {data.totalCount === 1 ? 'consultation' : 'consultations'}
              </span>
            </div>

            {data.records.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-12 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  {data.filters.search || data.filters.type
                    ? 'No matching completed consultations'
                    : 'No completed consultations yet'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.filters.search || data.filters.type
                    ? 'Try clearing or adjusting your search filters.'
                    : 'Only finalized consultations completed by your attending doctor are visible here.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {data.records.map((enc) => (
                  <div
                    key={enc.encounter_id}
                    className="rounded-xl border border-border bg-white p-5 transition-colors hover:border-teal-300"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#0F172A]">
                            Dr. {enc.doctor_name}
                          </span>
                          <EncounterTypeBadge
                            type={enc.encounter_type}
                            compact
                          />
                          <EncounterStatusBadge status={enc.status} />
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5 text-sky-700" />
                            {enc.department_name}
                            {enc.ward_name
                              ? ` · ${enc.ward_name}${enc.bed_number ? ` (Bed ${enc.bed_number})` : ''}`
                              : ''}
                          </span>
                          <span className="inline-flex items-center gap-1 font-medium text-foreground">
                            <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                            {formatPortalISTDateTime(
                              enc.ended_at ?? enc.started_at
                            )}{' '}
                            IST
                          </span>
                        </div>

                        {enc.diagnosis?.trim() && (
                          <p className="text-xs text-slate-700">
                            <strong className="text-[#0F172A]">
                              Diagnosis:
                            </strong>{' '}
                            {enc.diagnosis}
                          </p>
                        )}

                        {enc.chief_complaint?.trim() && (
                          <p className="line-clamp-2 text-xs text-muted-foreground">
                            <strong className="text-foreground">
                              Chief Complaint:
                            </strong>{' '}
                            {enc.chief_complaint}
                          </p>
                        )}
                      </div>

                      <Link
                        href={`${BASE_PATH}/${enc.encounter_id}`}
                        className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
                      >
                        View Summary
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

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <div>
          <p className="text-sm font-semibold text-[#0F766E]">
            Patient clinical record visibility
          </p>
          <p className="mt-0.5 text-xs text-[#0F766E]/80">
            In-progress draft consultations and internal clinical shift notes
            are not displayed here. Only finalized consultations completed by
            your attending doctor are released to your patient portal.
          </p>
        </div>
      </div>
    </div>
  )
}
