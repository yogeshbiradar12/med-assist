import {
  Activity,
  Bed,
  ClipboardList,
  Clock,
  UserRound,
} from 'lucide-react'

import type {
  NursingNoteSummary,
  PatientVitalSummary,
} from '@/types/database'
import {
  formatBloodPressure,
  formatNumberFixed,
  formatNursingISTDateTime,
} from '@/lib/nursing/utils'
import { VitalsSnapshot } from './vitals-snapshot'

type EncounterNursingPanelProps = {
  encounterId: string
  patientName: string
  encounterVitals: PatientVitalSummary[]
  patientVitalsHistory: PatientVitalSummary[]
  encounterNotes: NursingNoteSummary[]
  patientNotesHistory: NursingNoteSummary[]
}

export function EncounterNursingPanel({
  encounterId,
  patientName,
  encounterVitals,
  patientVitalsHistory,
  encounterNotes,
  patientNotesHistory,
}: EncounterNursingPanelProps) {
  const latestVital = encounterVitals[0] ?? patientVitalsHistory[0] ?? null
  const latestIsCurrentEncounter = latestVital?.encounter_id === encounterId

  return (
    <div className="space-y-6">
      {/* Read-Only Vital Signs Section */}
      <section className="premium-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Patient Vital Signs ({patientVitalsHistory.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Read-only latest measurements and authorized vital signs history
                for {patientName}.
              </p>
            </div>
          </div>

          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-600">
            Read-Only · {encounterVitals.length} in this encounter
          </span>
        </div>

        {/* Latest Vitals Snapshot */}
        {latestVital ? (
          <div className="rounded-xl border border-sky-100 bg-sky-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-900">
                Latest Vital Signs
              </p>
              <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200">
                {latestIsCurrentEncounter
                  ? 'Recorded during this encounter'
                  : 'Recorded during a prior encounter'}
              </span>
            </div>

            <VitalsSnapshot
              temperatureCelsius={latestVital.temperature_celsius}
              bpSystolic={latestVital.blood_pressure_systolic}
              bpDiastolic={latestVital.blood_pressure_diastolic}
              heartRateBpm={latestVital.heart_rate_bpm}
              respiratoryRate={latestVital.respiratory_rate}
              oxygenSaturation={latestVital.oxygen_saturation}
              weightKg={latestVital.weight_kg}
              heightCm={latestVital.height_cm}
              recordedAt={latestVital.recorded_at}
              recordedByName={latestVital.recorded_by_name}
              notes={latestVital.notes}
            />
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-8 text-center text-xs text-muted-foreground">
            No vital signs recorded for this patient within your authorized
            clinical encounters yet.
          </div>
        )}

        {/* Relevant Vital Signs History Table */}
        {patientVitalsHistory.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Vital Signs History
            </h3>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3.5 py-2.5 font-medium">
                      Recorded (IST)
                    </th>
                    <th scope="col" className="px-3.5 py-2.5 font-medium">
                      Temp
                    </th>
                    <th scope="col" className="px-3.5 py-2.5 font-medium">
                      BP
                    </th>
                    <th scope="col" className="px-3.5 py-2.5 font-medium">
                      HR
                    </th>
                    <th scope="col" className="px-3.5 py-2.5 font-medium">
                      RR
                    </th>
                    <th scope="col" className="px-3.5 py-2.5 font-medium">
                      SpO₂
                    </th>
                    <th scope="col" className="px-3.5 py-2.5 font-medium">
                      Wt / Ht
                    </th>
                    <th scope="col" className="px-3.5 py-2.5 font-medium">
                      Recorded By
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {patientVitalsHistory.slice(0, 15).map((v) => {
                    const temp = formatNumberFixed(v.temperature_celsius, 1)
                    const bp = formatBloodPressure(
                      v.blood_pressure_systolic,
                      v.blood_pressure_diastolic
                    )
                    const spo2 = formatNumberFixed(v.oxygen_saturation, 1)
                    const wt = formatNumberFixed(v.weight_kg, 1)
                    const ht = formatNumberFixed(v.height_cm, 1)
                    const isCurrent = v.encounter_id === encounterId

                    return (
                      <tr
                        key={v.vital_id}
                        className="align-top hover:bg-slate-50/70"
                      >
                        <td className="whitespace-nowrap px-3.5 py-2.5">
                          <div className="flex items-center gap-1.5 font-medium text-[#0F172A]">
                            <Clock className="h-3 w-3 text-slate-400" />
                            {formatNursingISTDateTime(v.recorded_at)}
                          </div>
                          {isCurrent && (
                            <span className="mt-1 inline-block rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
                              This Encounter
                            </span>
                          )}
                          {v.notes?.trim() && (
                            <p className="mt-1 max-w-xs whitespace-normal text-[11px] text-muted-foreground">
                              {v.notes}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-medium tabular-nums">
                          {temp !== null ? `${temp} °C` : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-medium tabular-nums">
                          {bp ?? '—'}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-medium tabular-nums">
                          {v.heart_rate_bpm !== null
                            ? `${v.heart_rate_bpm} bpm`
                            : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-medium tabular-nums">
                          {v.respiratory_rate !== null
                            ? `${v.respiratory_rate} /min`
                            : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-medium tabular-nums">
                          {spo2 !== null ? `${spo2}%` : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 tabular-nums text-muted-foreground">
                          {wt !== null || ht !== null
                            ? `${wt !== null ? `${wt} kg` : '—'} / ${ht !== null ? `${ht} cm` : '—'}`
                            : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-700">
                          {v.recorded_by_name}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Read-Only Nursing Observations & Notes Section */}
      <section className="premium-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Nursing Observations &amp; Notes ({patientNotesHistory.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Read-only care activity notes documented by authorized nursing
                staff for {patientName}.
              </p>
            </div>
          </div>

          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-600">
            Read-Only · {encounterNotes.length} in this encounter
          </span>
        </div>

        {patientNotesHistory.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-slate-50/70 px-6 py-8 text-center text-xs text-muted-foreground">
            No nursing notes recorded for this patient within your authorized
            clinical encounters yet.
          </div>
        ) : (
          <div className="divide-y rounded-xl border border-border">
            {patientNotesHistory.slice(0, 15).map((item) => {
              const isCurrent = item.encounter_id === encounterId

              return (
                <article key={item.note_id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                        <UserRound className="h-3.5 w-3.5 text-teal-700" />
                        {item.nurse_name}
                      </span>
                      {isCurrent && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
                          This Encounter
                        </span>
                      )}
                      {item.ward_name && item.bed_number && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Bed className="h-3 w-3" />
                          {item.ward_name} · Bed {item.bed_number}
                        </span>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {formatNursingISTDateTime(item.noted_at)} IST
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                    {item.note}
                  </p>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
