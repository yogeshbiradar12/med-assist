import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import {
  ArrowLeft,
  UserRound,
  Stethoscope,
  CalendarDays,
  Bed,
  Clock,
  AlertTriangle,
  History,
  Eye,
  Pill,
  Plus,
  FlaskConical,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  getEncounterById,
  getPatientConsultationHistory,
} from '@/lib/encounters/queries'
import { getEncounterNursingContext } from '@/lib/nursing/queries'
import { getEncounterPrescriptions } from '@/lib/prescriptions/queries'
import { getEncounterLabOrders } from '@/lib/laboratory/queries'
import type { LabResultDetail } from '@/types/database'
import { formatEncounterISTDateTime } from '@/lib/encounters/utils'
import {
  formatPrescriptionCode,
  formatPrescriptionISTDateTime,
} from '@/lib/prescriptions/utils'
import {
  formatLabISTDateTime,
  formatLabOrderCode,
} from '@/lib/laboratory/utils'
import {
  EncounterStatusBadge,
  EncounterTypeBadge,
} from '@/components/encounters/encounter-badges'
import { ClinicalEncounterEditor } from '@/components/encounters/encounter-editor-form'
import { EncounterNursingPanel } from '@/components/nursing/encounter-nursing-panel'
import { PrescriptionStatusBadge } from '@/components/prescriptions/prescription-status-badge'
import {
  LabOrderStatusBadge,
  LabResultStatusBadge,
} from '@/components/laboratory/lab-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Clinical Consultation',
}

type PageProps = {
  params: Promise<{
    id: string
  }>
}

export default function EncounterDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-28 rounded-2xl border bg-slate-100" />
          <div className="h-80 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading clinical encounter...
          </p>
        </div>
      }
    >
      <EncounterDetailContent params={params} />
    </Suspense>
  )
}

async function EncounterDetailContent({ params }: PageProps) {
  const user = await requirePageAuth('/dashboard/doctor/encounters')
  const { id } = await params

  const encounter = await getEncounterById(id)

  if (!encounter) {
    notFound()
  }

  const [priorHistory, nursingContext, encounterPrescriptions, encounterLabs] =
    await Promise.all([
      getPatientConsultationHistory(
        encounter.patient_id,
        encounter.encounter_id
      ).catch(() => []),
      getEncounterNursingContext(
        encounter.encounter_id,
        encounter.patient_id
      ).catch(() => ({
        encounterVitals: [],
        patientVitalsHistory: [],
        encounterNotes: [],
        patientNotesHistory: [],
      })),
      getEncounterPrescriptions(encounter.encounter_id).catch(() => []),
      getEncounterLabOrders(encounter.encounter_id).catch(() => ({
        orders: [],
        resultsByOrderId: {} as Record<string, LabResultDetail[]>,
      })),
    ])

  const canIssuePrescription =
    PERMISSIONS.canIssuePrescriptions.includes(user.profile.role) &&
    encounter.doctor_id === user.id &&
    encounter.status === 'OPEN' &&
    (!encounter.admission_id || encounter.admission_status === 'ADMITTED')

  const canOrderLabTests =
    PERMISSIONS.canOrderLabTests.includes(user.profile.role) &&
    encounter.doctor_id === user.id &&
    encounter.status === 'OPEN' &&
    (!encounter.admission_id || encounter.admission_status === 'ADMITTED')

  return (
    <div className="space-y-6 animate-enter">
      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/doctor/encounters"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to clinical encounters
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {encounter.appointment_id && (
            <Link
              href="/dashboard/doctor/appointments"
              className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Appointment Queue
            </Link>
          )}
          {encounter.admission_id && (
            <Link
              href="/dashboard/doctor/admissions"
              className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <Bed className="h-3.5 w-3.5" />
              Admitted Patients
            </Link>
          )}
        </div>
      </div>

      {/* Patient & Encounter Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <UserRound className="h-6 w-6" />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold text-[#0F172A]">
                  {encounter.patient_name}
                </h1>
                <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                  {encounter.patient_mrn}
                </span>
                <EncounterTypeBadge type={encounter.encounter_type} />
                <EncounterStatusBadge status={encounter.status} />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="capitalize">
                  Gender: {encounter.patient_gender.toLowerCase()}
                </span>
                <span>
                  Blood Group:{' '}
                  <strong className="text-foreground">
                    {encounter.patient_blood_group || 'Unknown'}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Stethoscope className="h-3.5 w-3.5 text-teal-700" />
                  Dr. {encounter.doctor_name} ({encounter.department_name})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <Clock className="h-3.5 w-3.5 text-teal-700" />
                  Started: {formatEncounterISTDateTime(encounter.started_at)}{' '}
                  IST
                </span>
                {encounter.ended_at && (
                  <span>
                    Completed: {formatEncounterISTDateTime(encounter.ended_at)}{' '}
                    IST
                  </span>
                )}
                {encounter.ward_name && encounter.bed_number && (
                  <span className="inline-flex items-center gap-1 font-medium text-sky-900">
                    <Bed className="h-3.5 w-3.5 text-sky-700" />
                    {encounter.ward_name} · Bed {encounter.bed_number}
                  </span>
                )}
                {encounter.appointment_scheduled_at && (
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
                    Appointment:{' '}
                    {formatEncounterISTDateTime(
                      encounter.appointment_scheduled_at
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-slate-50 px-3.5 py-2 text-xs">
            <p className="text-[11px] text-muted-foreground">Encounter ID</p>
            <p className="font-mono text-[11px] font-semibold text-foreground">
              {encounter.encounter_id.slice(0, 8).toUpperCase()}
            </p>
          </div>
        </div>

        {/* Known Allergies Alert */}
        {encounter.patient_allergies?.trim() && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Recorded Patient Allergies</p>
              <p className="mt-0.5">{encounter.patient_allergies}</p>
            </div>
          </div>
        )}
      </div>

      {/* Clinical Consultation Editor / Read-Only View */}
      <ClinicalEncounterEditor
        encounterId={encounter.encounter_id}
        encounterType={encounter.encounter_type}
        status={encounter.status}
        initialChiefComplaint={encounter.chief_complaint}
        initialDiagnosis={encounter.diagnosis}
        initialTreatmentPlan={encounter.treatment_plan}
        endedAt={encounter.ended_at}
        hasLinkedAppointment={Boolean(encounter.appointment_id)}
        hasLinkedAdmission={Boolean(encounter.admission_id)}
      />

      {/* Encounter Prescriptions Section */}
      <section className="premium-card p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-emerald-50 text-emerald-700">
              <Pill className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Prescriptions ({encounterPrescriptions.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Clinical prescriptions linked to this encounter (queued for
                pharmacy dispensing).
              </p>
            </div>
          </div>

          {canIssuePrescription ? (
            <Link
              href={`/dashboard/doctor/prescriptions/new?encounter=${encounter.encounter_id}`}
              className="premium-button inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Prescription
            </Link>
          ) : (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-600">
              {encounter.status !== 'OPEN'
                ? 'Prescribing closes once encounter is finalized'
                : 'Doctor-only action'}
            </span>
          )}
        </div>

        {encounterPrescriptions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-8 text-center text-xs text-muted-foreground">
            {canIssuePrescription
              ? 'No prescriptions have been issued for this consultation yet. Click "Create Prescription" above to prescribe medicines.'
              : 'No prescriptions were recorded for this consultation.'}
          </div>
        ) : (
          <div className="divide-y rounded-xl border border-border">
            {encounterPrescriptions.map((rx) => (
              <div
                key={rx.prescription_id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0F172A]">
                      {formatPrescriptionCode(rx.prescription_id)}
                    </span>
                    <PrescriptionStatusBadge status={rx.status} />
                    <span className="text-xs text-muted-foreground">
                      {formatPrescriptionISTDateTime(rx.created_at)} IST
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">
                    <strong>
                      {rx.item_count}{' '}
                      {rx.item_count === 1 ? 'medicine' : 'medicines'}
                    </strong>{' '}
                    ({rx.total_quantity} total units)
                    {rx.notes?.trim() ? ` · ${rx.notes}` : ''}
                  </p>
                </div>

                <Link
                  href={`/dashboard/doctor/prescriptions/${rx.prescription_id}`}
                  className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  View / Print
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Encounter Laboratory Orders & Results Section */}
      <section className="premium-card p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-blue-50 text-blue-700">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Laboratory Orders &amp; Results ({encounterLabs.orders.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Diagnostic lab tests linked to this consultation. Pending tests
                continue processing independently after consultation completion.
              </p>
            </div>
          </div>

          {canOrderLabTests ? (
            <Link
              href={`/dashboard/doctor/lab-orders/new?encounter=${encounter.encounter_id}`}
              className="premium-button inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Order Lab Tests
            </Link>
          ) : (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-600">
              {encounter.status !== 'OPEN'
                ? 'Existing orders still receive finalized results'
                : 'Doctor-only action'}
            </span>
          )}
        </div>

        {encounterLabs.orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-8 text-center text-xs text-muted-foreground">
            {canOrderLabTests
              ? 'No laboratory tests ordered for this consultation yet. Click "Order Lab Tests" above to request diagnostic testing.'
              : 'No laboratory tests were ordered for this consultation.'}
          </div>
        ) : (
          <div className="divide-y rounded-xl border border-border">
            {encounterLabs.orders.map((order) => {
              const orderResults =
                encounterLabs.resultsByOrderId[order.lab_order_id] ?? []

              return (
                <div key={order.lab_order_id} className="p-4 space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#0F172A]">
                          {formatLabOrderCode(order.lab_order_id)}
                        </span>
                        <LabOrderStatusBadge status={order.status} />
                        <span className="text-xs text-muted-foreground">
                          {formatLabISTDateTime(order.ordered_at)} IST
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">
                        <strong>
                          {order.finalized_count}/{order.test_count} finalized
                        </strong>
                        {order.notes?.trim() ? ` · ${order.notes}` : ''}
                      </p>
                    </div>

                    <Link
                      href={`/dashboard/doctor/lab-orders/${order.lab_order_id}`}
                      className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {order.status === 'COMPLETED'
                        ? 'View / Print Report'
                        : 'View Order'}
                    </Link>
                  </div>

                  {orderResults.length > 0 && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {orderResults.map((res) => {
                        const isFinalized = Boolean(res.resulted_at)
                        return (
                          <div
                            key={res.result_id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0F172A]">
                                {res.test_name}{' '}
                                <span className="font-mono font-normal text-muted-foreground">
                                  ({res.test_code})
                                </span>
                              </p>
                              {isFinalized ? (
                                <p className="mt-0.5 font-medium text-slate-800">
                                  {res.value} {res.unit ?? ''}
                                  {res.catalog_normal_range
                                    ? ` · Ref: ${res.catalog_normal_range}`
                                    : ''}
                                </p>
                              ) : (
                                <p className="mt-0.5 italic text-muted-foreground">
                                  Awaiting laboratory finalization
                                </p>
                              )}
                            </div>
                            <LabResultStatusBadge
                              status={res.status}
                              isFinalized={isFinalized}
                            />
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Read-Only Patient Vital Signs & Nursing Notes */}
      <EncounterNursingPanel
        encounterId={encounter.encounter_id}
        patientName={encounter.patient_name}
        encounterVitals={nursingContext.encounterVitals}
        patientVitalsHistory={nursingContext.patientVitalsHistory}
        encounterNotes={nursingContext.encounterNotes}
        patientNotesHistory={nursingContext.patientNotesHistory}
      />

      {/* Authorized Prior Consultation History */}
      <section className="premium-card p-6">
        <div className="mb-4 flex items-center gap-3">
          <div className="premium-icon bg-slate-100 text-slate-700">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Prior Consultation History ({priorHistory.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Previous clinical encounters for {encounter.patient_name} within
              your authorized scope.
            </p>
          </div>
        </div>

        {priorHistory.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-8 text-center text-xs text-muted-foreground">
            No prior consultations recorded for this patient.
          </div>
        ) : (
          <div className="divide-y rounded-xl border border-border">
            {priorHistory.map((item) => (
              <div
                key={item.encounter_id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <EncounterTypeBadge type={item.encounter_type} compact />
                    <EncounterStatusBadge status={item.status} />
                    <span className="text-xs text-muted-foreground">
                      {formatEncounterISTDateTime(item.started_at)} IST
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#0F172A]">
                    {item.diagnosis?.trim() || 'Diagnosis not recorded'}
                  </p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {item.chief_complaint?.trim() ||
                      'Chief complaint not recorded'}
                  </p>
                </div>

                <Link
                  href={`/dashboard/doctor/encounters/${item.encounter_id}`}
                  className="premium-button-outline inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Open
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
