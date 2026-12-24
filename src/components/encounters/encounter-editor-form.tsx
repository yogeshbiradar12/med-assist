'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Save,
  CheckCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Lock,
  FileText,
  Stethoscope,
  ClipboardList,
} from 'lucide-react'

import type { EncounterStatus, EncounterType } from '@/types/database'
import {
  completeEncounterAction,
  updateEncounterAction,
} from '@/lib/encounters/actions'
import { formatEncounterISTDateTime } from '@/lib/encounters/utils'

type Props = {
  encounterId: string
  encounterType: EncounterType
  status: EncounterStatus
  initialChiefComplaint: string | null
  initialDiagnosis: string | null
  initialTreatmentPlan: string | null
  endedAt: string | null
  hasLinkedAppointment: boolean
  hasLinkedAdmission: boolean
}

const inputClass =
  'premium-input w-full border bg-background px-3.5 py-2.5 text-sm outline-none'

export function ClinicalEncounterEditor({
  encounterId,
  encounterType,
  status,
  initialChiefComplaint,
  initialDiagnosis,
  initialTreatmentPlan,
  endedAt,
  hasLinkedAppointment,
  hasLinkedAdmission,
}: Props) {
  const router = useRouter()
  const [chiefComplaint, setChiefComplaint] = useState(
    initialChiefComplaint ?? ''
  )
  const [diagnosis, setDiagnosis] = useState(initialDiagnosis ?? '')
  const [treatmentPlan, setTreatmentPlan] = useState(initialTreatmentPlan ?? '')

  const [saving, setSaving] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [confirmComplete, setConfirmComplete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const isReadOnly = status !== 'OPEN'
  const isBusy = saving || completing

  async function handleSaveDraft() {
    if (isBusy || isReadOnly) return

    const formData = new FormData()
    formData.set('encounter_id', encounterId)
    formData.set('chief_complaint', chiefComplaint)
    formData.set('diagnosis', diagnosis)
    formData.set('treatment_plan', treatmentPlan)

    setSaving(true)
    setConfirmComplete(false)
    setError(null)
    setSuccess(null)

    try {
      const res = await updateEncounterAction(formData)
      if (res.error) {
        setError(res.error)
      } else {
        setSuccess('Consultation notes saved.')
        router.refresh()
      }
    } catch {
      setError('Unable to save consultation notes. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  async function handleComplete() {
    if (isBusy || isReadOnly) return

    if (
      chiefComplaint.trim().length < 3 ||
      diagnosis.trim().length < 3 ||
      treatmentPlan.trim().length < 3
    ) {
      setConfirmComplete(false)
      setError(
        'Chief complaint, diagnosis, and treatment plan must each contain at least 3 characters before completing the consultation.'
      )
      return
    }

    const formData = new FormData()
    formData.set('encounter_id', encounterId)
    formData.set('chief_complaint', chiefComplaint)
    formData.set('diagnosis', diagnosis)
    formData.set('treatment_plan', treatmentPlan)

    setCompleting(true)
    setConfirmComplete(false)
    setError(null)
    setSuccess(null)

    try {
      const res = await completeEncounterAction(formData)
      if (res.error) {
        setError(res.error)
      } else {
        setSuccess(
          hasLinkedAppointment
            ? 'Consultation completed and linked OPD appointment marked COMPLETED.'
            : 'Inpatient consultation completed. Admission and bed allocation remain active.'
        )
        router.refresh()
      }
    } catch {
      setError('Could not confirm consultation completion. Please refresh.')
    } finally {
      setCompleting(false)
    }
  }

  // Strictly read-only presentation for COMPLETED or CANCELLED encounters
  if (isReadOnly) {
    return (
      <div className="space-y-5">
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <div>
            <p className="text-sm font-semibold text-emerald-950">
              {status === 'COMPLETED'
                ? 'Completed consultation — read-only clinical record'
                : 'Cancelled consultation — read-only record'}
            </p>
            <p className="mt-0.5 text-xs text-emerald-800">
              {endedAt
                ? `Finalized on ${formatEncounterISTDateTime(endedAt)} IST. Completed clinical encounters cannot be edited to preserve medical record integrity.`
                : 'This encounter is closed and cannot be modified.'}
            </p>
          </div>
        </div>

        <section className="premium-card p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <FileText className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Chief Complaint
            </h2>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {initialChiefComplaint?.trim() || 'Not recorded'}
          </p>
        </section>

        <section className="premium-card p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <Stethoscope className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Diagnosis
            </h2>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {initialDiagnosis?.trim() || 'Not recorded'}
          </p>
        </section>

        <section className="premium-card p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="premium-icon bg-purple-50 text-purple-700">
              <ClipboardList className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Treatment Plan
            </h2>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {initialTreatmentPlan?.trim() || 'Not recorded'}
          </p>
        </section>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {success && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <fieldset disabled={isBusy} className="space-y-5 disabled:opacity-70">
        {/* Chief Complaint */}
        <section className="premium-card p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <label
                htmlFor="chief_complaint"
                className="block text-base font-semibold text-[#0F172A]"
              >
                Chief Complaint *
              </label>
              <p className="text-xs text-muted-foreground">
                Clinician-recorded presenting symptoms and reason for
                consultation.
              </p>
            </div>
          </div>

          <textarea
            id="chief_complaint"
            name="chief_complaint"
            rows={3}
            maxLength={2000}
            value={chiefComplaint}
            onChange={(e) => {
              setChiefComplaint(e.target.value)
              setSuccess(null)
            }}
            placeholder="Record patient's presenting symptoms, onset, and duration..."
            className={inputClass}
          />
          <p className="mt-1.5 text-right text-xs text-muted-foreground">
            {chiefComplaint.length} / 2000 characters
          </p>
        </section>

        {/* Diagnosis */}
        <section className="premium-card p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div>
              <label
                htmlFor="diagnosis"
                className="block text-base font-semibold text-[#0F172A]"
              >
                Clinical Diagnosis *
              </label>
              <p className="text-xs text-muted-foreground">
                Clinician assessment, provisional or confirmed diagnosis.
              </p>
            </div>
          </div>

          <textarea
            id="diagnosis"
            name="diagnosis"
            rows={3}
            maxLength={2000}
            value={diagnosis}
            onChange={(e) => {
              setDiagnosis(e.target.value)
              setSuccess(null)
            }}
            placeholder="Enter clinician's assessment and diagnosis..."
            className={inputClass}
          />
          <p className="mt-1.5 text-right text-xs text-muted-foreground">
            {diagnosis.length} / 2000 characters
          </p>
        </section>

        {/* Treatment Plan */}
        <section className="premium-card p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="premium-icon bg-purple-50 text-purple-700">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <label
                htmlFor="treatment_plan"
                className="block text-base font-semibold text-[#0F172A]"
              >
                Treatment Plan *
              </label>
              <p className="text-xs text-muted-foreground">
                Documented care instructions, follow-up plan, and clinical
                notes.
              </p>
            </div>
          </div>

          <textarea
            id="treatment_plan"
            name="treatment_plan"
            rows={4}
            maxLength={4000}
            value={treatmentPlan}
            onChange={(e) => {
              setTreatmentPlan(e.target.value)
              setSuccess(null)
            }}
            placeholder="Document treatment plan, monitoring notes, and follow-up instructions..."
            className={inputClass}
          />
          <p className="mt-1.5 text-right text-xs text-muted-foreground">
            {treatmentPlan.length} / 4000 characters
          </p>
        </section>

        {/* Action Bar */}
        <div className="premium-card p-5">
          {confirmComplete ? (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-950">
                Finalize and lock this {encounterType === 'INPATIENT' ? 'IPD' : 'OPD'}{' '}
                consultation?
              </p>
              <p className="text-xs text-amber-900">
                {hasLinkedAppointment
                  ? 'Completing this encounter will lock the clinical notes as read-only and automatically mark the linked OPD appointment as COMPLETED.'
                  : hasLinkedAdmission
                    ? 'Completing this inpatient encounter will lock these notes as read-only. The patient admission and allocated bed will remain active (discharge is handled separately).'
                    : 'Once completed, this clinical encounter becomes read-only.'}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleComplete}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                >
                  {completing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Completing...
                    </>
                  ) : (
                    <>
                      <CheckCheck className="h-4 w-4" />
                      Confirm Complete Consultation
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmComplete(false)}
                  className="premium-button-outline px-4 py-2 text-xs"
                >
                  Keep Editing
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                {hasLinkedAppointment
                  ? 'Save drafts while consulting. Completing finishes both the encounter and appointment.'
                  : 'Save drafts anytime. Completing an IPD consultation preserves the active admission and bed.'}
              </p>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleSaveDraft}
                  className="premium-button-outline inline-flex items-center gap-2 px-4 py-2.5 text-sm"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      Save Changes
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setError(null)
                    setSuccess(null)
                    setConfirmComplete(true)
                  }}
                  className="premium-button inline-flex items-center gap-2 px-5 py-2.5 text-sm"
                >
                  <CheckCheck className="h-4 w-4" />
                  Complete Consultation
                </button>
              </div>
            </div>
          )}
        </div>
      </fieldset>
    </div>
  )
}
