import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Heart,
  Pill,
  Stethoscope,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPrescriptionDetail } from '@/lib/prescriptions/queries'
import {
  formatPrescriptionCode,
  formatPrescriptionISTDateTime,
} from '@/lib/prescriptions/utils'
import { calculatePatientAgeYears } from '@/lib/encounters/utils'
import { PrescriptionStatusBadge } from '@/components/prescriptions/prescription-status-badge'
import { PrintPrescriptionButton } from '@/components/prescriptions/print-prescription-button'
import { EncounterTypeBadge } from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Prescription Details',
}

type PageProps = {
  params: Promise<{
    id: string
  }>
  searchParams: Promise<{
    created?: string
  }>
}

export default function PrescriptionDetailPage({
  params,
  searchParams,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading prescription details...
          </p>
        </div>
      }
    >
      <PrescriptionDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function PrescriptionDetailContent({ params, searchParams }: PageProps) {
  await requirePageAuth('/dashboard/doctor/prescriptions')
  const [{ id }, query] = await Promise.all([params, searchParams])

  const detail = await getPrescriptionDetail(id)

  if (!detail) {
    notFound()
  }

  const { prescription, items } = detail
  const rxCode = formatPrescriptionCode(prescription.prescription_id)
  const patientAge = calculatePatientAgeYears(
    prescription.patient_date_of_birth
  )
  const justCreated = query.created === '1'

  return (
    <div className="space-y-6 animate-enter print:space-y-4">
      {/* Top Action Bar (Hidden in Print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/doctor/prescriptions"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to prescriptions
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dashboard/doctor/encounters/${prescription.encounter_id}`}
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Stethoscope className="h-3.5 w-3.5" />
            Open Encounter
          </Link>
          <PrintPrescriptionButton />
        </div>
      </div>

      {/* Creation Feedback Banner (Hidden in Print) */}
      {justCreated && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 print:hidden"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Prescription <strong>{rxCode}</strong> has been issued with status{' '}
            <strong>PENDING</strong> and is now available to the hospital
            pharmacy for dispensing.
          </span>
        </div>
      )}

      {/* Printable Prescription Document */}
      <article className="premium-card overflow-hidden print:rounded-none print:border print:border-slate-300 print:shadow-none">
        {/* Document Header */}
        <header className="border-b border-border bg-slate-50/70 p-6 print:bg-white">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-white print:border print:border-teal-700 print:bg-white print:text-teal-700">
                <Heart className="h-5 w-5" />
              </div>
              <div>
                <p className="text-lg font-bold tracking-tight text-[#0F172A]">
                  MED<span className="text-teal-700">ASSIST</span> Hospital
                </p>
                <p className="text-xs text-muted-foreground">
                  Official Clinical Prescription
                </p>
              </div>
            </div>

            <div className="space-y-1.5 sm:text-right">
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-bold text-[#0F172A]">
                  {rxCode}
                </span>
                <PrescriptionStatusBadge status={prescription.status} />
              </div>
              <p className="inline-flex items-center gap-1 text-xs text-muted-foreground sm:justify-end">
                <Clock className="h-3.5 w-3.5" />
                Issued: {formatPrescriptionISTDateTime(prescription.created_at)}{' '}
                IST
              </p>
            </div>
          </div>
        </header>

        {/* Patient & Prescriber Details */}
        <div className="grid gap-4 border-b border-border p-6 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Patient Information
            </p>
            <div className="flex items-center gap-2">
              <UserRound className="h-4 w-4 text-teal-700 print:hidden" />
              <p className="text-base font-bold text-[#0F172A]">
                {prescription.patient_name}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
              <span className="font-mono font-semibold">
                MRN: {prescription.patient_mrn}
              </span>
              <span className="capitalize">
                {prescription.patient_gender.toLowerCase()}
              </span>
              <span>Age: {patientAge} yrs</span>
            </div>
            {prescription.patient_allergies?.trim() && (
              <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>
                  <strong>Allergies:</strong> {prescription.patient_allergies}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-1.5 sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Prescribing Clinician
            </p>
            <p className="text-base font-bold text-[#0F172A]">
              Dr. {prescription.doctor_name}
            </p>
            <p className="text-xs text-slate-700">
              {prescription.department_name}
              {prescription.doctor_specialization
                ? ` · ${prescription.doctor_specialization}`
                : ''}
            </p>
            {prescription.doctor_license_number && (
              <p className="font-mono text-xs text-muted-foreground">
                Reg / License: {prescription.doctor_license_number}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1 sm:justify-end">
              <EncounterTypeBadge
                type={prescription.encounter_type}
                compact
              />
              <span className="font-mono text-[11px] text-muted-foreground">
                Encounter: {prescription.encounter_id.slice(0, 8).toUpperCase()}
              </span>
            </div>
          </div>
        </div>

        {/* Rx Prescribed Medicines Table */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 font-serif text-sm font-bold text-teal-800 print:border print:border-teal-700">
              Rx
            </span>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#0F172A]">
              Prescribed Medicines ({items.length})
            </h2>
          </div>

          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              No medicine items recorded on this prescription.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      #
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Medicine
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Dosage
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Frequency
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Duration
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Quantity
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Administration Instructions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.map((item, idx) => (
                    <tr key={item.item_id} className="align-top">
                      <td className="px-4 py-3 font-mono text-muted-foreground">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F172A]">
                          {item.medicine_name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {[item.generic_name, item.form, item.strength]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-[#0F172A]">
                        {item.dosage}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        {item.frequency}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                        {item.duration_days}{' '}
                        {item.duration_days === 1 ? 'day' : 'days'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-[#0F172A]">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.instructions || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Additional Prescription Notes */}
          {prescription.notes?.trim() && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 print:bg-white">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Additional Clinical &amp; Dispensing Instructions
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                {prescription.notes}
              </p>
            </div>
          )}
        </div>

        {/* Footer: Pharmacy Status & Signature Block */}
        <footer className="border-t border-border bg-slate-50/50 p-6 print:bg-white">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1 text-xs text-muted-foreground">
              <p className="inline-flex items-center gap-1.5 font-medium text-[#0F172A]">
                <Pill className="h-3.5 w-3.5 text-teal-700" />
                Pharmacy Status: {prescription.status}
              </p>
              {prescription.dispensed_at ? (
                <p>
                  Dispensed on{' '}
                  {formatPrescriptionISTDateTime(prescription.dispensed_at)} IST
                  {prescription.dispensed_by_name
                    ? ` by ${prescription.dispensed_by_name}`
                    : ''}
                </p>
              ) : (
                <p>
                  Awaiting verification and dispensing by MED ASSIST Hospital
                  Pharmacy.
                </p>
              )}
              <p className="font-mono text-[10px]">
                Reference ID: {prescription.prescription_id}
              </p>
            </div>

            <div className="sm:text-right">
              <div className="mt-4 inline-block min-w-[180px] border-t border-slate-400 pt-1.5 text-xs">
                <p className="font-semibold text-[#0F172A]">
                  Dr. {prescription.doctor_name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Authorized Prescribing Clinician
                </p>
              </div>
            </div>
          </div>
        </footer>
      </article>
    </div>
  )
}
