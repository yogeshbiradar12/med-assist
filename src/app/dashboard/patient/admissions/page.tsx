import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Bed,
  Building2,
  Stethoscope,
  Clock,
  History,
  ShieldCheck,
  AlertCircle,
  FileText,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientPortalAdmissions } from '@/lib/admissions/queries'
import {
  formatAdmissionISTDateTime,
  formatStayDuration,
} from '@/lib/admissions/utils'
import { AdmissionStatusBadge } from '@/components/admissions/admission-status-badge'
import type { AdmissionSummary } from '@/types/database'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Admissions',
}

export default function PatientAdmissionsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-56 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading your admission records...
          </p>
        </div>
      }
    >
      <PatientAdmissionsContent />
    </Suspense>
  )
}

function PatientAdmissionCard({
  adm,
  serverNowIso,
}: {
  adm: AdmissionSummary
  serverNowIso: string
}) {
  return (
    <div className="rounded-xl border border-border bg-white p-5 transition-colors hover:border-teal-200">
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
              <Building2 className="h-4 w-4 text-teal-700" />
              {adm.ward_name} · Bed{' '}
              <span className="font-mono">{adm.bed_number}</span>
            </span>
            <AdmissionStatusBadge status={adm.status} />
          </div>
          <span className="text-xs text-muted-foreground">
            {formatStayDuration(
              adm.admitted_at,
              adm.discharged_at,
              serverNowIso
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Stethoscope className="h-3.5 w-3.5 text-sky-700" />
            Dr. {adm.doctor_name} ({adm.department_name})
          </span>
          {adm.ward_floor && <span>{adm.ward_floor}</span>}
          <span className="inline-flex items-center gap-1 font-medium text-foreground">
            <Clock className="h-3.5 w-3.5 text-teal-700" />
            Admitted: {formatAdmissionISTDateTime(adm.admitted_at)} IST
          </span>
          {adm.discharged_at && (
            <span className="inline-flex items-center gap-1">
              {adm.status === 'DISCHARGED' ? 'Discharged:' : 'Transferred:'}{' '}
              {formatAdmissionISTDateTime(adm.discharged_at)} IST
            </span>
          )}
        </div>

        <p className="inline-flex items-start gap-1.5 text-xs text-muted-foreground">
          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>
            <strong className="text-foreground">Reason:</strong>{' '}
            {adm.admission_reason}
          </span>
        </p>

        {adm.discharge_summary?.trim() && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <p className="font-semibold text-[#0F172A]">
              {adm.status === 'DISCHARGED'
                ? 'Discharge Summary'
                : 'Transfer Note'}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
              {adm.discharge_summary}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

async function PatientAdmissionsContent() {
  const user = await requirePageAuth('/dashboard/patient/admissions')

  let data: Awaited<ReturnType<typeof getPatientPortalAdmissions>> | null = null
  let errorMessage = ''

  try {
    data = await getPatientPortalAdmissions()
  } catch {
    errorMessage =
      'We could not retrieve your admission records right now. Ensure migration 023 is applied or contact hospital support.'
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
            <div className="premium-icon bg-teal-50 text-teal-700">
              <Bed className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                My Hospital Admissions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                View your current inpatient status, ward allocation, and past
                discharge summaries (IST).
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
              Unable to load admissions
            </p>
            <p className="mt-1 text-xs text-red-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Unlinked Patient Account Notice */}
      {data && !data.linkedPatient && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <p className="text-sm font-semibold text-amber-800">
            Patient record not yet created
          </p>
          <p className="mt-1 text-xs text-amber-700">
            Please visit reception to have your medical record created by a
            staff member. Once your account ({user.profile.full_name}) is linked
            to your verified hospital patient record, your admission records
            will appear here automatically.
          </p>
        </div>
      )}

      {/* Linked Patient Admissions */}
      {data && data.linkedPatient && (
        <>
          {/* Current Admission */}
          <section className="premium-card p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="premium-icon bg-teal-50 text-teal-700">
                <Bed className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Current Admission
                </h2>
                <p className="text-xs text-muted-foreground">
                  Your active inpatient ward and bed allocation, if currently
                  admitted.
                </p>
              </div>
            </div>

            {data.activeAdmission ? (
              <PatientAdmissionCard
                adm={data.activeAdmission}
                serverNowIso={data.serverNowIso}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-8 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  No active inpatient admission
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  You are not currently admitted as an inpatient.
                </p>
              </div>
            )}
          </section>

          {/* Past Admissions */}
          <section className="premium-card p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="premium-icon bg-slate-100 text-slate-700">
                <History className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Previous Admissions ({data.history.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Past discharges and ward transfer history.
                </p>
              </div>
            </div>

            {data.history.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-8 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  No previous admission records
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Completed hospital admissions and discharge summaries will
                  appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.history.map((adm) => (
                  <PatientAdmissionCard
                    key={adm.admission_id}
                    adm={adm}
                    serverNowIso={data.serverNowIso}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <div>
          <p className="text-sm font-semibold text-[#0F766E]">
            Patient privacy
          </p>
          <p className="mt-0.5 text-xs text-[#0F766E]/80">
            You can only view admission records linked to your own verified
            patient profile.
          </p>
        </div>
      </div>
    </div>
  )
}
