'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bed,
  CheckCircle2,
  Info,
  Loader2,
  Save,
  Stethoscope,
} from 'lucide-react'

import type { NurseAssignedPatient } from '@/types/database'
import { recordPatientVitalsAction } from '@/lib/nursing/actions'
import { VitalsSnapshot } from './vitals-snapshot'

type RecordVitalsFormProps = {
  patients: NurseAssignedPatient[]
  defaultPatientId?: string
  defaultEncounterId?: string
  defaultRecordedAtLocal: string
}

export function RecordVitalsForm({
  patients,
  defaultPatientId = '',
  defaultEncounterId = '',
  defaultRecordedAtLocal,
}: RecordVitalsFormProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const initialPatient =
    patients.find(
      (p) =>
        (defaultEncounterId && p.open_encounter_id === defaultEncounterId) ||
        (defaultPatientId && p.patient_id === defaultPatientId)
    ) ??
    patients.find((p) => Boolean(p.open_encounter_id)) ??
    patients[0]

  const [selectedAdmissionId, setSelectedAdmissionId] = useState(
    initialPatient?.admission_id ?? ''
  )
  const [temperature, setTemperature] = useState('')
  const [systolic, setSystolic] = useState('')
  const [diastolic, setDiastolic] = useState('')
  const [heartRate, setHeartRate] = useState('')
  const [respiratoryRate, setRespiratoryRate] = useState('')
  const [oxygenSaturation, setOxygenSaturation] = useState('')
  const [weightKg, setWeightKg] = useState('')
  const [heightCm, setHeightCm] = useState('')
  const [recordedAt, setRecordedAt] = useState(defaultRecordedAtLocal)
  const [notes, setNotes] = useState('')

  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const selectedPatient =
    patients.find((p) => p.admission_id === selectedAdmissionId) ?? null
  const canSubmit = Boolean(selectedPatient?.open_encounter_id) && !isPending

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')

    if (!selectedPatient) {
      setErrorMessage('Please select an assigned admitted patient.')
      return
    }

    if (!selectedPatient.open_encounter_id) {
      setErrorMessage(
        'An OPEN inpatient clinical encounter initiated by the attending doctor is required before vitals can be recorded.'
      )
      return
    }

    const formData = new FormData()
    formData.set('encounter_id', selectedPatient.open_encounter_id)
    formData.set('patient_id', selectedPatient.patient_id)
    formData.set('temperature_celsius', temperature)
    formData.set('blood_pressure_systolic', systolic)
    formData.set('blood_pressure_diastolic', diastolic)
    formData.set('heart_rate_bpm', heartRate)
    formData.set('respiratory_rate', respiratoryRate)
    formData.set('oxygen_saturation', oxygenSaturation)
    formData.set('weight_kg', weightKg)
    formData.set('height_cm', heightCm)
    formData.set('recorded_at', recordedAt)
    formData.set('notes', notes)

    startTransition(async () => {
      const result = await recordPatientVitalsAction(formData)

      if (result.error) {
        setErrorMessage(result.error)
        return
      }

      setSuccessMessage(
        `Vital signs recorded for ${selectedPatient.patient_name} (${selectedPatient.patient_mrn}).`
      )
      setTemperature('')
      setSystolic('')
      setDiastolic('')
      setHeartRate('')
      setRespiratoryRate('')
      setOxygenSaturation('')
      setWeightKg('')
      setHeightCm('')
      setNotes('')
      router.refresh()
    })
  }

  if (patients.length === 0) {
    return (
      <div className="premium-card p-6">
        <div className="flex items-start gap-3 rounded-xl border border-dashed border-border bg-slate-50 p-5">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
          <div>
            <p className="text-sm font-semibold text-[#0F172A]">
              No active admitted patients available in your scope
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Vital signs can only be recorded for currently admitted patients
              assigned to your active nursing department.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="premium-card p-6 space-y-5">
      <div className="flex items-start gap-3">
        <div className="premium-icon bg-sky-50 text-sky-700">
          <Activity className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">
            Record Patient Vital Signs
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Enter one or more observed measurements. Inputs validate physical
            plausibility only and accept genuine abnormal clinical readings.
          </p>
        </div>
      </div>

      {/* Patient / Active Admission Selector */}
      <div className="space-y-2">
        <label
          htmlFor="vitals-patient-select"
          className="block text-xs font-semibold text-[#0F172A]"
        >
          Assigned Admitted Patient *
        </label>
        <select
          id="vitals-patient-select"
          value={selectedAdmissionId}
          onChange={(e) => {
            setSelectedAdmissionId(e.target.value)
            setErrorMessage('')
            setSuccessMessage('')
          }}
          className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
        >
          {patients.map((pt) => (
            <option key={pt.admission_id} value={pt.admission_id}>
              {pt.patient_name} ({pt.patient_mrn}) — {pt.ward_name} · Bed{' '}
              {pt.bed_number}{' '}
              {pt.open_encounter_id
                ? '— Open Encounter Ready'
                : '— Awaiting Doctor Consultation'}
            </option>
          ))}
        </select>
      </div>

      {/* Selected Patient Context Card */}
      {selectedPatient && (
        <div className="rounded-xl border border-border bg-slate-50/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#0F172A]">
                {selectedPatient.patient_name}{' '}
                <span className="font-mono text-xs font-normal text-muted-foreground">
                  ({selectedPatient.patient_mrn})
                </span>
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-medium text-teal-800">
                  <Bed className="h-3.5 w-3.5" />
                  {selectedPatient.ward_name} · Bed {selectedPatient.bed_number}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Stethoscope className="h-3.5 w-3.5 text-sky-700" />
                  Dr. {selectedPatient.doctor_name}
                </span>
                <span>{selectedPatient.department_name}</span>
              </div>
            </div>

            {selectedPatient.open_encounter_id ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                Open Encounter Ready (
                {selectedPatient.open_encounter_id.slice(0, 8).toUpperCase()})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                No Open Encounter
              </span>
            )}
          </div>

          {selectedPatient.patient_allergies?.trim() && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>
                <strong>Recorded Allergies:</strong>{' '}
                {selectedPatient.patient_allergies}
              </span>
            </div>
          )}

          {!selectedPatient.open_encounter_id && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  Open inpatient consultation required
                </p>
                <p className="mt-0.5">
                  Vital signs must be linked to an active OPEN clinical
                  encounter. Ask Dr. {selectedPatient.doctor_name} to start an
                  IPD consultation from the doctor admissions workspace before
                  recording new vitals.
                </p>
              </div>
            </div>
          )}

          {selectedPatient.latest_vital_id && (
            <div className="border-t border-slate-200 pt-2.5">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Most Recent Recorded Vitals
              </p>
              <VitalsSnapshot
                temperatureCelsius={selectedPatient.latest_temperature_celsius}
                bpSystolic={selectedPatient.latest_bp_systolic}
                bpDiastolic={selectedPatient.latest_bp_diastolic}
                heartRateBpm={selectedPatient.latest_heart_rate_bpm}
                respiratoryRate={selectedPatient.latest_respiratory_rate}
                oxygenSaturation={selectedPatient.latest_oxygen_saturation}
                weightKg={selectedPatient.latest_weight_kg}
                heightCm={selectedPatient.latest_height_cm}
                recordedAt={selectedPatient.latest_vital_recorded_at}
                compact
              />
            </div>
          )}
        </div>
      )}

      {/* Feedback Alerts */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Vital Signs Measurement Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <label
            htmlFor="temperature_celsius"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Body Temperature (°C)
          </label>
          <input
            id="temperature_celsius"
            type="number"
            inputMode="decimal"
            step="0.1"
            min={25}
            max={45}
            value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
            placeholder="e.g. 37.2"
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm tabular-nums outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">Range: 25–45 °C</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="heart_rate_bpm"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Heart Rate / Pulse (bpm)
          </label>
          <input
            id="heart_rate_bpm"
            type="number"
            inputMode="numeric"
            step="1"
            min={20}
            max={300}
            value={heartRate}
            onChange={(e) => setHeartRate(e.target.value)}
            placeholder="e.g. 78"
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm tabular-nums outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">Range: 20–300 bpm</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="blood_pressure_systolic"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Systolic BP (mmHg)
          </label>
          <input
            id="blood_pressure_systolic"
            type="number"
            inputMode="numeric"
            step="1"
            min={50}
            max={300}
            value={systolic}
            onChange={(e) => setSystolic(e.target.value)}
            placeholder="e.g. 120"
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm tabular-nums outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">Range: 50–300 mmHg</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="blood_pressure_diastolic"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Diastolic BP (mmHg)
          </label>
          <input
            id="blood_pressure_diastolic"
            type="number"
            inputMode="numeric"
            step="1"
            min={20}
            max={200}
            value={diastolic}
            onChange={(e) => setDiastolic(e.target.value)}
            placeholder="e.g. 80"
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm tabular-nums outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">Range: 20–200 mmHg</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="respiratory_rate"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Respiratory Rate (/min)
          </label>
          <input
            id="respiratory_rate"
            type="number"
            inputMode="numeric"
            step="1"
            min={4}
            max={60}
            value={respiratoryRate}
            onChange={(e) => setRespiratoryRate(e.target.value)}
            placeholder="e.g. 16"
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm tabular-nums outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">
            Range: 4–60 breaths/min
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="oxygen_saturation"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Oxygen Saturation SpO₂ (%)
          </label>
          <input
            id="oxygen_saturation"
            type="number"
            inputMode="decimal"
            step="0.1"
            min={50}
            max={100}
            value={oxygenSaturation}
            onChange={(e) => setOxygenSaturation(e.target.value)}
            placeholder="e.g. 98.0"
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm tabular-nums outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">Range: 50–100%</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="weight_kg"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Weight (kg)
          </label>
          <input
            id="weight_kg"
            type="number"
            inputMode="decimal"
            step="0.1"
            min={0.5}
            max={500}
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            placeholder="e.g. 68.5"
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm tabular-nums outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">Range: 0.5–500 kg</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="height_cm"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Height (cm)
          </label>
          <input
            id="height_cm"
            type="number"
            inputMode="decimal"
            step="0.1"
            min={20}
            max={300}
            value={heightCm}
            onChange={(e) => setHeightCm(e.target.value)}
            placeholder="e.g. 170"
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm tabular-nums outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">Range: 20–300 cm</p>
        </div>
      </div>

      {/* Recorded Date/Time and Observation Notes */}
      <div className="grid gap-4 sm:grid-cols-12">
        <div className="space-y-1.5 sm:col-span-4">
          <label
            htmlFor="recorded_at"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Recorded Date &amp; Time (IST)
          </label>
          <input
            id="recorded_at"
            type="datetime-local"
            value={recordedAt}
            onChange={(e) => setRecordedAt(e.target.value)}
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">
            Leave set to current IST time or adjust within the encounter window.
          </p>
        </div>

        <div className="space-y-1.5 sm:col-span-8">
          <label
            htmlFor="vitals_notes"
            className="block text-xs font-medium text-[#0F172A]"
          >
            Measurement Notes (Optional)
          </label>
          <input
            id="vitals_notes"
            type="text"
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Patient resting in bed, room air SpO2..."
            disabled={!selectedPatient?.open_encounter_id || isPending}
            className="premium-input w-full border bg-background px-3 py-2 text-sm outline-none disabled:opacity-60"
          />
          <p className="text-[11px] text-muted-foreground">
            Context for how readings were taken (max 1,000 characters).
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-[11px] text-muted-foreground">
          Recorded vitals are saved permanently with your verified staff
          identity and linked to the selected encounter.
        </p>

        <button
          type="submit"
          disabled={!canSubmit}
          className="premium-button inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving Vitals...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Save Vital Signs
            </>
          )}
        </button>
      </div>
    </form>
  )
}
