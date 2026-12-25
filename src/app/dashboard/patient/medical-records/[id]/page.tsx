import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  Bed,
  Building2,
  CalendarDays,
  ClipboardList,
  FlaskConical,
  Pill,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientMedicalRecordDetail } from '@/lib/patient-portal/queries'
import {
  formatPortalISTDate,
  formatPortalISTDateTime,
} from '@/lib/patient-portal/utils'
import { formatPrescriptionCode } from '@/lib/prescriptions/utils'
import { formatLabOrderCode } from '@/lib/laboratory/utils'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import {
  EncounterStatusBadge,
  EncounterTypeBadge,
} from '@/components/encounters/encounter-badges'
import { PrescriptionStatusBadge } from '@/components/prescriptions/prescription-status-badge'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Consultation Summary',
}

type PageProps = {
  params: Promise<{
    id: string
  }>
}

export default function PatientMedicalRecordDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="h-64 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading consultation summary...
          </p>
        </div>
      }
    >
      <PatientMedicalRecordDetailContent params={params} />
    </Suspense>
  )
}

async function PatientMedicalRecordDetailContent({ params }: PageProps) {
  const user = await requirePageAuth('/dashboard/patient/medical-records')
  const { id } = await params

  const { linkedPatient, detail } = await getPatientMedicalRecordDetail(id)

  if (!linkedPatient) {
    return (
      <div className="space-y-6 animate-enter">
        <Link
          href="/dashboard/patient/medical-records"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to medical records
        </Link>
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="your consultation summary"
        />
      </div>
    )
  }

  if (!detail) {
    notFound()
  }

  const { encounter, prescriptions, labReports } = detail

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/patient/medical-records"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to medical records
      </Link>

      {/* Consultation Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="premium-icon bg-indigo-50 text-indigo-700">
              <Stethoscope className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-[#0F172A]">
                  Consultation with Dr. {encounter.doctor_name}
                </h1>
                <EncounterTypeBadge type={encounter.encounter_type} compact />
                <EncounterStatusBadge status={encounter.status} />
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5 text-sky-700" />
                  {encounter.department_name}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                  Started: {formatPortalISTDateTime(encounter.started_at)} IST
                </span>
                {encounter.ended_at && (
                  <span>
                    Completed: {formatPortalISTDateTime(encounter.ended_at)} IST
                  </span>
                )}
              </div>

              {encounter.ward_name && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-sky-800">
                  <Bed className="h-3.5 w-3.5" />
                  Inpatient Ward: {encounter.ward_name}
                  {encounter.bed_number ? ` · Bed ${encounter.bed_number}` : ''}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs">
            <p className="text-teal-800">Encounter Reference</p>
            <p className="font-mono text-sm font-bold text-teal-900">
              ENC-{encounter.encounter_id.slice(0, 8).toUpperCase()}
            </p>
          </div>
        </div>
      </div>

      {/* Authorized Consultation Clinical Summary */}
      <section className="premium-card p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="premium-icon bg-teal-50 text-teal-700">
            <ClipboardList className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Consultation Summary
            </h2>
            <p className="text-xs text-muted-foreground">
              Finalized clinical details released by your attending doctor.
            </p>
          </div>
        </div>

        <div className="grid gap-4">
          <div className="rounded-xl border border-border bg-slate-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Chief Complaint
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-[#0F172A]">
              {encounter.chief_complaint?.trim() || 'Not recorded'}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-slate-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Diagnosis
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-[#0F172A]">
              {encounter.diagnosis?.trim() || 'Not recorded'}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-slate-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Treatment Plan &amp; Follow-up Advice
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-[#0F172A]">
              {encounter.treatment_plan?.trim() || 'Not recorded'}
            </p>
          </div>
        </div>
      </section>

      {/* Linked Prescriptions & Released Lab Reports */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Prescriptions */}
        <section className="premium-card p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="premium-icon bg-emerald-50 text-emerald-700">
              <Pill className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Prescriptions ({prescriptions.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Medicines prescribed during this consultation
              </p>
            </div>
          </div>

          {prescriptions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-4 py-8 text-center text-xs text-muted-foreground">
              No prescriptions were issued during this consultation.
            </div>
          ) : (
            <div className="space-y-3">
              {prescriptions.map((rx) => (
                <Link
                  key={rx.prescription_id}
                  href={`/dashboard/patient/prescriptions/${rx.prescription_id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white p-4 transition-colors hover:border-teal-300"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F172A]">
                        {formatPrescriptionCode(rx.prescription_id)}
                      </span>
                      <PrescriptionStatusBadge status={rx.status} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {rx.item_count}{' '}
                      {rx.item_count === 1 ? 'medicine' : 'medicines'} · Issued{' '}
                      {formatPortalISTDate(rx.created_at)}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-teal-700" />
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Released Laboratory Reports */}
        <section className="premium-card p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="premium-icon bg-blue-50 text-blue-700">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Released Lab Reports ({labReports.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Finalized diagnostic reports linked to this consultation
              </p>
            </div>
          </div>

          {labReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-4 py-8 text-center text-xs text-muted-foreground">
              No finalized laboratory reports available for this consultation.
              Pending lab tests appear automatically once finalized by
              laboratory staff.
            </div>
          ) : (
            <div className="space-y-3">
              {labReports.map((report) => (
                <Link
                  key={report.lab_order_id}
                  href={`/dashboard/patient/lab-reports/${report.lab_order_id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white p-4 transition-colors hover:border-teal-300"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F172A]">
                        {formatLabOrderCode(report.lab_order_id)}
                      </span>
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        Finalized
                      </span>
                    </div>
                    <p className="truncate text-xs font-medium text-[#0F172A]">
                      {report.test_names}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Ordered {formatPortalISTDate(report.ordered_at)} ·{' '}
                      {report.finalized_count} finalized{' '}
                      {report.finalized_count === 1 ? 'test' : 'tests'}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-teal-700" />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <p className="text-xs text-[#0F766E]">
          This consultation summary is read-only and restricted to your own
          verified patient record ({linkedPatient.mrn}). Please consult your
          attending physician for medical questions or follow-up care.
        </p>
      </div>
    </div>
  )
}
