import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Bed,
  UserRound,
  Building2,
  Clock,
  CheckCircle2,
  ArrowRightLeft,
  History,
  ShieldCheck,
  AlertCircle,
  Search,
  Filter,
  PenLine,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getAdmissions,
  getTransferTargets,
  type ActiveWardOption,
} from '@/lib/admissions/queries'
import { getEncounters } from '@/lib/encounters/queries'
import {
  formatAdmissionISTDateTime,
  formatStayDuration,
} from '@/lib/admissions/utils'
import { AdmissionStatusBadge } from '@/components/admissions/admission-status-badge'
import { DischargePatientPanel } from '@/components/admissions/discharge-panel'
import { TransferPatientPanel } from '@/components/admissions/transfer-panel'
import { StartConsultationButton } from '@/components/encounters/start-consultation-button'
import type { ClinicalEncounterSummary } from '@/types/database'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Admitted Patients',
}

const BASE_PATH = '/dashboard/doctor/admissions'

type PageProps = {
  searchParams: Promise<{
    tab?: string
    q?: string
  }>
}

export default function DoctorAdmissionsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-24 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading your admitted patients...
          </p>
        </div>
      }
    >
      <DoctorAdmissionsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function DoctorAdmissionsContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const isAdminPreview = user.profile.role === 'ADMIN'

  const params = await searchParams
  const tab: 'active' | 'history' =
    params.tab === 'history' ? 'history' : 'active'
  const search = typeof params.q === 'string' ? params.q.trim() : ''

  let data: Awaited<ReturnType<typeof getAdmissions>> | null = null
  let transferWards: ActiveWardOption[] = []
  let encountersList: ClinicalEncounterSummary[] = []
  let errorMessage = ''

  try {
    const [admRes, targetRes, encRes] = await Promise.all([
      getAdmissions({ search }),
      getTransferTargets(),
      getEncounters({ type: 'INPATIENT' }).catch(() => null),
    ])
    data = admRes
    transferWards = targetRes.wards
    encountersList = encRes?.allEncounters ?? []
  } catch {
    errorMessage =
      'Unable to load your admitted patients right now. Ensure migration 023 is applied and refresh.'
  }

  const openIpdEncounterByAdmissionId = new Map<
    string,
    ClinicalEncounterSummary
  >()
  const ipdCountByAdmissionId = new Map<string, number>()

  for (const enc of encountersList) {
    if (!enc.admission_id) continue
    ipdCountByAdmissionId.set(
      enc.admission_id,
      (ipdCountByAdmissionId.get(enc.admission_id) ?? 0) + 1
    )
    if (enc.status === 'OPEN') {
      openIpdEncounterByAdmissionId.set(enc.admission_id, enc)
    }
  }

  const activeTotal = data?.stats.activeCount ?? 0
  const dischargedTotal = data?.stats.dischargedCount ?? 0
  const transferredTotal = data?.stats.transferredCount ?? 0

  const displayedAdmissions =
    tab === 'active'
      ? (data?.activeAdmissions ?? [])
      : (data?.historyAdmissions ?? [])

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
            <div className="premium-icon bg-teal-50 text-teal-700">
              <Bed className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Admitted Patients &amp; Discharge
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Dr. {user.profile.full_name} · Review assigned inpatients,
                manage transfers, and authorize clinical discharges.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Scope Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="text-sm font-semibold text-teal-900">
            {isAdminPreview
              ? 'Administrator inpatient view'
              : 'Assigned inpatient care & clinical discharge authority'}
          </p>
          <p className="mt-0.5 text-xs text-teal-800">
            {isAdminPreview
              ? 'Signed in as Administrator. Viewing all hospital admissions.'
              : 'You can view only admissions assigned to you and issue clinical discharge summaries. Discharging a patient automatically releases their allocated bed.'}
          </p>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <Bed className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Currently Admitted
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? activeTotal : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Discharged
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? dischargedTotal : '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Transferred
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums">
                {data ? transferredTotal : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="premium-card overflow-hidden">
        <div className="flex flex-col gap-4 border-b p-5 sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" className="inline-flex flex-wrap gap-2">
            <Link
              href={`${BASE_PATH}?tab=active${search ? `&q=${encodeURIComponent(search)}` : ''}`}
              role="tab"
              aria-selected={tab === 'active'}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                tab === 'active'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'border border-border bg-background text-muted-foreground hover:bg-slate-50'
              }`}
            >
              Active Admissions ({data?.activeAdmissions.length ?? 0})
            </Link>

            <Link
              href={`${BASE_PATH}?tab=history${search ? `&q=${encodeURIComponent(search)}` : ''}`}
              role="tab"
              aria-selected={tab === 'history'}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                tab === 'history'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'border border-border bg-background text-muted-foreground hover:bg-slate-50'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Admission History ({data?.historyAdmissions.length ?? 0})
            </Link>
          </div>

          <form
            action={BASE_PATH}
            method="get"
            className="flex flex-wrap items-center gap-2"
          >
            <input type="hidden" name="tab" value={tab} />
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                name="q"
                defaultValue={search}
                maxLength={100}
                placeholder="Search patient, MRN, ward..."
                className="premium-input border bg-background py-2 pl-8 pr-3 text-xs outline-none"
              />
            </div>
            <button
              type="submit"
              className="premium-button-outline inline-flex items-center gap-1 px-3 py-2 text-xs"
            >
              <Filter className="h-3.5 w-3.5" />
              Filter
            </button>
            {search && (
              <Link
                href={`${BASE_PATH}?tab=${tab}`}
                className="text-xs font-medium text-brand-primary hover:underline"
              >
                Clear
              </Link>
            )}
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
        {data && displayedAdmissions.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Bed className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              {tab === 'active'
                ? 'No currently admitted patients'
                : 'No admission history found'}
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {search
                ? 'Try clearing or adjusting your search query.'
                : tab === 'active'
                  ? 'Patients admitted under your care by reception will appear here automatically.'
                  : 'Discharged and transferred patient admissions will appear here.'}
            </p>
          </div>
        )}

        {/* Admissions List */}
        {data && displayedAdmissions.length > 0 && (
          <div className="divide-y">
            {displayedAdmissions.map((adm) => (
              <div key={adm.admission_id} className="space-y-4 p-5">
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <UserRound className="h-5 w-5" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-[#0F172A]">
                        {adm.patient_name}
                      </h3>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                        {adm.patient_mrn}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs capitalize text-slate-700">
                        {adm.patient_gender.toLowerCase()}
                      </span>
                      {adm.patient_blood_group && (
                        <span className="rounded bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                          {adm.patient_blood_group}
                        </span>
                      )}
                      <AdmissionStatusBadge status={adm.status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <Building2 className="h-3.5 w-3.5 text-teal-700" />
                        {adm.ward_name} · Bed{' '}
                        <span className="font-mono font-bold">
                          {adm.bed_number}
                        </span>
                        {adm.ward_floor ? ` (${adm.ward_floor})` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-500" />
                        Admitted {formatAdmissionISTDateTime(adm.admitted_at)} (
                        {formatStayDuration(
                          adm.admitted_at,
                          adm.discharged_at,
                          data.serverNowIso
                        )}
                        )
                      </span>
                      {isAdminPreview && (
                        <span>Attending: Dr. {adm.doctor_name}</span>
                      )}
                    </div>

                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        Admission Reason:{' '}
                      </span>
                      {adm.admission_reason}
                    </p>

                    {adm.discharged_at && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                        <p className="font-semibold text-[#0F172A]">
                          {adm.status === 'DISCHARGED'
                            ? 'Discharge Summary'
                            : 'Transfer Note'}{' '}
                          · {formatAdmissionISTDateTime(adm.discharged_at)}
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                          {adm.discharge_summary || 'Not recorded'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {adm.status === 'ADMITTED' && (
                  <div className="flex flex-col gap-3 pl-0 sm:pl-15">
                    <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const openEnc = openIpdEncounterByAdmissionId.get(
                          adm.admission_id
                        )
                        const visitCount =
                          ipdCountByAdmissionId.get(adm.admission_id) ?? 0

                        return (
                          <>
                            {openEnc ? (
                              <Link
                                href={`/dashboard/doctor/encounters/${openEnc.encounter_id}`}
                                className="premium-button inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                              >
                                <PenLine className="h-3.5 w-3.5" />
                                Continue Open IPD Consultation
                              </Link>
                            ) : (
                              <StartConsultationButton
                                mode="ipd"
                                admissionId={adm.admission_id}
                                label="Start IPD Consultation"
                              />
                            )}

                            {visitCount > 0 && (
                              <Link
                                href={`/dashboard/doctor/encounters?patientId=${adm.patient_id}&type=INPATIENT`}
                                className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                              >
                                <History className="h-3.5 w-3.5" />
                                Consultations ({visitCount})
                              </Link>
                            )}
                          </>
                        )
                      })()}
                    </div>

                    <DischargePatientPanel
                      admissionId={adm.admission_id}
                      patientName={adm.patient_name}
                      wardName={adm.ward_name}
                      bedNumber={adm.bed_number}
                    />
                    <TransferPatientPanel
                      admissionId={adm.admission_id}
                      patientName={adm.patient_name}
                      currentWardName={adm.ward_name}
                      currentBedId={adm.bed_id}
                      currentBedNumber={adm.bed_number}
                      wards={transferWards}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
