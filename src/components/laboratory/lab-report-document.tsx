import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  Heart,
  UserRound,
} from 'lucide-react'

import type { LabOrderSummary, LabResultDetail } from '@/types/database'
import {
  formatLabISTDateTime,
  formatLabOrderCode,
} from '@/lib/laboratory/utils'
import { calculatePatientAgeYears } from '@/lib/encounters/utils'
import { EncounterTypeBadge } from '@/components/encounters/encounter-badges'
import { LabOrderStatusBadge, LabResultStatusBadge } from './lab-badges'

type LabReportDocumentProps = {
  order: LabOrderSummary
  results: LabResultDetail[]
}

export function LabReportDocument({ order, results }: LabReportDocumentProps) {
  const orderCode = formatLabOrderCode(order.lab_order_id)
  const patientAge = calculatePatientAgeYears(order.patient_date_of_birth)
  const isFinalizedReport = order.status === 'COMPLETED'
  const isCancelled = order.status === 'CANCELLED'

  const latestResultTimestamp = results
    .map((r) => r.resulted_at)
    .filter((ts): ts is string => Boolean(ts))
    .sort()
    .at(-1)

  const staffAuthors = Array.from(
    new Set(
      results
        .filter((r) => Boolean(r.resulted_at) && Boolean(r.interpreted_by_name))
        .map((r) => r.interpreted_by_name as string)
    )
  )

  return (
    <article className="premium-card overflow-hidden print:rounded-none print:border print:border-slate-300 print:shadow-none">
      {/* Draft / Finalized Report Status Banner */}
      {isFinalizedReport ? (
        <div className="flex items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50/80 px-6 py-2.5 text-xs font-semibold text-emerald-900 print:bg-white print:border-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            FINALIZED LABORATORY REPORT
          </span>
          {latestResultTimestamp && (
            <span className="font-normal text-emerald-800">
              Finalized {formatLabISTDateTime(latestResultTimestamp)} IST
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-xs font-semibold text-amber-950 print:bg-white print:border-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            {isCancelled
              ? 'CANCELLED LABORATORY ORDER — NOT A VALID DIAGNOSTIC REPORT'
              : 'DRAFT / PRELIMINARY REPORT — NOT FINALIZED'}
          </span>
          <span className="font-normal">
            {order.finalized_count}/{order.test_count} tests finalized
          </span>
        </div>
      )}

      {/* Hospital Header */}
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
                Clinical Pathology &amp; Diagnostic Laboratory Report
              </p>
            </div>
          </div>

          <div className="space-y-1.5 sm:text-right">
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-bold text-[#0F172A]">
                {orderCode}
              </span>
              <LabOrderStatusBadge status={order.status} />
            </div>
            <p className="inline-flex items-center gap-1 text-xs text-muted-foreground sm:justify-end">
              <Clock className="h-3.5 w-3.5" />
              Ordered: {formatLabISTDateTime(order.ordered_at)} IST
            </p>
          </div>
        </div>
      </header>

      {/* Patient & Ordering Clinician Details */}
      <div className="grid gap-4 border-b border-border p-6 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Patient Information
          </p>
          <div className="flex items-center gap-2">
            <UserRound className="h-4 w-4 text-teal-700 print:hidden" />
            <p className="text-base font-bold text-[#0F172A]">
              {order.patient_name}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
            <span className="font-mono font-semibold">
              MRN: {order.patient_mrn}
            </span>
            <span className="capitalize">
              {order.patient_gender.toLowerCase()}
            </span>
            <span>Age: {patientAge} yrs</span>
          </div>
        </div>

        <div className="space-y-1.5 sm:text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Ordering Clinician
          </p>
          <p className="text-base font-bold text-[#0F172A]">
            Dr. {order.doctor_name}
          </p>
          <p className="text-xs text-slate-700">{order.department_name}</p>
          <div className="flex flex-wrap items-center gap-2 pt-1 sm:justify-end">
            <EncounterTypeBadge type={order.encounter_type} compact />
            <span className="font-mono text-[11px] text-muted-foreground">
              Encounter: {order.encounter_id.slice(0, 8).toUpperCase()}
            </span>
          </div>
        </div>
      </div>

      {/* Clinical Order Instructions */}
      {order.notes?.trim() && (
        <div className="border-b border-border bg-slate-50/50 px-6 py-3.5 text-xs print:bg-white">
          <span className="font-semibold text-[#0F172A]">
            Clinical Reason / Instructions:{' '}
          </span>
          <span className="text-slate-700">{order.notes}</span>
        </div>
      )}

      {/* Results Table */}
      <div className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#0F172A]">
            Laboratory Test Results ({results.length})
          </h2>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50 text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Test
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Result
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Unit
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Reference Range
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Observations &amp; Verification
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {results.map((r) => {
                const isFinalized = Boolean(r.resulted_at)
                return (
                  <tr key={r.result_id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0F172A]">
                        {r.test_name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        {r.test_code} · {r.test_category}
                      </p>
                    </td>

                    <td className="px-4 py-3 font-semibold text-[#0F172A]">
                      {isFinalized ? (
                        r.value
                      ) : r.value ? (
                        <span className="italic text-sky-800">
                          {r.value} (Draft)
                        </span>
                      ) : (
                        <span className="font-normal italic text-muted-foreground">
                          Pending
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {r.unit || '—'}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {r.catalog_normal_range || 'Not specified in catalog'}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <LabResultStatusBadge
                        status={r.status}
                        isFinalized={isFinalized}
                        hasDraftValue={Boolean(r.value)}
                      />
                    </td>

                    <td className="px-4 py-3 text-slate-700 space-y-1">
                      {r.notes?.trim() ? (
                        <p className="whitespace-pre-wrap">{r.notes}</p>
                      ) : (
                        <p className="text-muted-foreground">—</p>
                      )}
                      {isFinalized && r.resulted_at && (
                        <p className="text-[11px] text-muted-foreground">
                          Verified {formatLabISTDateTime(r.resulted_at)} IST
                          {r.interpreted_by_name
                            ? ` by ${r.interpreted_by_name}`
                            : ''}
                        </p>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-border bg-slate-50/50 p-6 print:bg-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1 text-xs text-muted-foreground">
            <p className="font-medium text-[#0F172A]">
              Report Status:{' '}
              {isFinalizedReport
                ? 'FINALIZED'
                : isCancelled
                  ? 'CANCELLED'
                  : 'PRELIMINARY / DRAFT'}
            </p>
            <p>
              Results are recorded by authorized MED ASSIST laboratory staff and
              should be correlated clinically by the attending physician.
            </p>
            <p className="font-mono text-[10px]">
              Order Reference: {order.lab_order_id}
            </p>
          </div>

          <div className="sm:text-right">
            <div className="mt-3 inline-block min-w-[200px] border-t border-slate-400 pt-1.5 text-xs">
              <p className="font-semibold text-[#0F172A]">
                {staffAuthors.length > 0
                  ? staffAuthors.join(', ')
                  : 'Pending Lab Verification'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Authorized Laboratory Staff
              </p>
            </div>
          </div>
        </div>
      </footer>
    </article>
  )
}
