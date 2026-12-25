'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  Bed,
  CheckCircle2,
  ClipboardList,
  Info,
  Loader2,
  Save,
  Stethoscope,
} from 'lucide-react'

import type { NurseAssignedPatient } from '@/types/database'
import { recordNursingNoteAction } from '@/lib/nursing/actions'

type RecordNursingNoteFormProps = {
  patients: NurseAssignedPatient[]
  defaultPatientId?: string
  defaultEncounterId?: string
  defaultNotedAtLocal: string
}

export function RecordNursingNoteForm({
  patients,
  defaultPatientId = '',
  defaultEncounterId = '',
  defaultNotedAtLocal,
}: RecordNursingNoteFormProps) {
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
  const [note, setNote] = useState('')
  const [notedAt, setNotedAt] = useState(defaultNotedAtLocal)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const selectedPatient =
    patients.find((p) => p.admission_id === selectedAdmissionId) ?? null
  const canSubmit =
    Boolean(selectedPatient?.open_encounter_id) &&
    note.trim().length >= 3 &&
    !isPending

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
        'An OPEN inpatient clinical encounter initiated by the attending doctor is required before adding a nursing note.'
      )
      return
    }

    const formData = new FormData()
    formData.set('encounter_id', selectedPatient.open_encounter_id)
    formData.set('patient_id', selectedPatient.patient_id)
    formData.set('note', note)
    formData.set('noted_at', notedAt)

    startTransition(async () => {
      const result = await recordNursingNoteAction(formData)

      if (result.error) {
        setErrorMessage(result.error)
        return
      }

      setSuccessMessage(
        `Nursing observation recorded for ${selectedPatient.patient_name} (${selectedPatient.patient_mrn}).`
      )
      setNote('')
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
              Nursing notes can only be recorded for currently admitted patients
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
        <div className="premium-icon bg-teal-50 text-teal-700">
          <ClipboardList className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">
            Add Nursing Observation / Care Note
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Document bedside observations, care activities, and shift handover
            notes. Saved notes are preserved permanently in the patient&apos;s
            clinical record.
          </p>
        </div>
      </div>

      {/* Patient Selector */}
      <div className="space-y-2">
        <label
          htmlFor="note-patient-select"
          className="block text-xs font-semibold text-[#0F172A]"
        >
          Assigned Admitted Patient *
        </label>
        <select
          id="note-patient-select"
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

      {/* Selected Patient Context */}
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
                  Nursing notes must be attached to an active OPEN clinical
                  encounter. Ask Dr. {selectedPatient.doctor_name} to open an
                  IPD consultation from the doctor admissions workspace first.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Alerts */}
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

      {/* Observation Note Input */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="nursing_note_body"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Nursing Observation &amp; Care Activity Note *
          </label>
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {note.trim().length} / 2000
          </span>
        </div>
        <textarea
          id="nursing_note_body"
          rows={4}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={!selectedPatient?.open_encounter_id || isPending}
          placeholder="Document patient comfort, hydration, wound dressing status, mobility, intake/output observations, or shift handover updates..."
          className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none disabled:opacity-60"
        />
      </div>

      {/* Timestamp */}
      <div className="max-w-xs space-y-1.5">
        <label
          htmlFor="noted_at"
          className="block text-xs font-medium text-[#0F172A]"
        >
          Observation Date &amp; Time (IST)
        </label>
        <input
          id="noted_at"
          type="datetime-local"
          value={notedAt}
          onChange={(e) => setNotedAt(e.target.value)}
          disabled={!selectedPatient?.open_encounter_id || isPending}
          className="premium-input w-full border bg-background px-3 py-2 text-sm outline-none disabled:opacity-60"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-[11px] text-muted-foreground">
          Notes are attributed automatically to your authenticated nursing
          profile and cannot be deleted once recorded.
        </p>

        <button
          type="submit"
          disabled={!canSubmit}
          className="premium-button inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving Note...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Record Nursing Note
            </>
          )}
        </button>
      </div>
    </form>
  )
}
