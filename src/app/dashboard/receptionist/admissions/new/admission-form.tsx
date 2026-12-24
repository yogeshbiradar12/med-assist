'use client'

import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  UserRound,
  Stethoscope,
  Bed,
  FileText,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  RotateCcw,
  Building2,
} from 'lucide-react'

import {
  admitPatientAction,
  type AdmissionActionResult,
} from '@/lib/admissions/actions'
import type {
  ActiveWardOption,
  AdmissionPatientOption,
} from '@/lib/admissions/queries'
import type { AdmissionDoctor } from '@/types/database'
import { formatLabel } from '@/lib/wards/utils'

const inputClass =
  'premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none'
const labelClass = 'mb-1.5 block text-sm font-medium'

type Props = {
  patients: AdmissionPatientOption[]
  doctors: AdmissionDoctor[]
  wards: ActiveWardOption[]
  totalAvailableBeds: number
  initialPatientId?: string
}

export default function PatientAdmissionForm({
  patients,
  doctors,
  wards,
  totalAvailableBeds,
  initialPatientId = '',
}: Props) {
  const router = useRouter()
  const submittingRef = useRef(false)

  const validInitialPatient = patients.some(
    (p) => p.id === initialPatientId && !p.is_currently_admitted
  )
    ? initialPatientId
    : ''

  const [patientSearch, setPatientSearch] = useState('')
  const [selectedPatientId, setSelectedPatientId] =
    useState(validInitialPatient)
  const [selectedDoctorId, setSelectedDoctorId] = useState('')
  const [selectedWardId, setSelectedWardId] = useState('')
  const [selectedBedId, setSelectedBedId] = useState('')
  const [admissionReason, setAdmissionReason] = useState('')

  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<AdmissionActionResult | null>(null)
  const [admittedSummary, setAdmittedSummary] = useState<{
    patientName: string
    patientMrn: string
    doctorName: string
    wardName: string
    bedNumber: string
  } | null>(null)

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase()
    if (!q) return patients
    return patients.filter(
      (p) =>
        p.full_name.toLowerCase().includes(q) ||
        p.mrn.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
    )
  }, [patients, patientSearch])

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? null,
    [patients, selectedPatientId]
  )

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.doctor_id === selectedDoctorId) ?? null,
    [doctors, selectedDoctorId]
  )

  const selectedWard = useMemo(
    () => wards.find((w) => w.id === selectedWardId) ?? null,
    [wards, selectedWardId]
  )

  const selectedBed = useMemo(
    () =>
      selectedWard?.available_beds.find((b) => b.id === selectedBedId) ?? null,
    [selectedWard, selectedBedId]
  )

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current || result?.success) return

    if (!selectedPatientId) {
      setResult({ error: 'Please select a registered patient.' })
      return
    }

    if (selectedPatient?.is_currently_admitted) {
      setResult({
        error:
          'This patient already has an active admission. Discharge or transfer the current admission first.',
      })
      return
    }

    if (!selectedDoctorId) {
      setResult({ error: 'Please select an active attending doctor.' })
      return
    }

    if (!selectedWardId || !selectedBedId) {
      setResult({ error: 'Please select an active ward and an available bed.' })
      return
    }

    if (admissionReason.trim().length < 3) {
      setResult({
        error: 'Please enter an admission reason (at least 3 characters).',
      })
      return
    }

    const formData = new FormData()
    formData.set('patient_id', selectedPatientId)
    formData.set('doctor_id', selectedDoctorId)
    formData.set('ward_id', selectedWardId)
    formData.set('bed_id', selectedBedId)
    formData.set('admission_reason', admissionReason)

    submittingRef.current = true
    setPending(true)
    setResult(null)

    try {
      const res = await admitPatientAction(formData)
      setResult(res)

      if (
        res.success &&
        selectedPatient &&
        selectedDoctor &&
        selectedWard &&
        selectedBed
      ) {
        setAdmittedSummary({
          patientName: selectedPatient.full_name,
          patientMrn: selectedPatient.mrn,
          doctorName: selectedDoctor.doctor_name,
          wardName: selectedWard.name,
          bedNumber: selectedBed.bed_number,
        })
        router.refresh()
      }
    } catch {
      setResult({
        error:
          'Admission could not be confirmed. Check the admissions directory before retrying.',
      })
    } finally {
      submittingRef.current = false
      setPending(false)
    }
  }

  function resetForm() {
    if (submittingRef.current) return
    setPatientSearch('')
    setSelectedPatientId('')
    setSelectedDoctorId('')
    setSelectedWardId('')
    setSelectedBedId('')
    setAdmissionReason('')
    setResult(null)
    setAdmittedSummary(null)
    router.refresh()
  }

  const prerequisitesMissing =
    patients.length === 0 || doctors.length === 0 || totalAvailableBeds === 0

  return (
    <div className="space-y-5">
      {/* Success confirmation */}
      {result?.success && admittedSummary && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-5"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
            <div className="space-y-2">
              <h2 className="font-semibold text-emerald-950">
                Patient admitted and bed allocated
              </h2>
              <p className="text-sm text-emerald-800">
                <span className="font-semibold">
                  {admittedSummary.patientName}
                </span>{' '}
                ({admittedSummary.patientMrn}) has been admitted under{' '}
                <span className="font-semibold">
                  Dr. {admittedSummary.doctorName}
                </span>{' '}
                in{' '}
                <span className="font-semibold">
                  {admittedSummary.wardName}
                </span>{' '}
                — Bed{' '}
                <span className="font-mono font-bold">
                  {admittedSummary.bedNumber}
                </span>{' '}
                (now marked <span className="font-semibold">OCCUPIED</span>).
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/dashboard/receptionist/admissions"
                  className="premium-button inline-flex items-center gap-2 px-4 py-2 text-sm"
                >
                  View Admissions
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/dashboard/receptionist/beds"
                  className="premium-button-outline inline-flex items-center gap-2 px-4 py-2 text-sm"
                >
                  Check Bed Availability
                </Link>
                <button
                  type="button"
                  onClick={resetForm}
                  className="premium-button-outline inline-flex items-center gap-2 px-4 py-2 text-sm"
                >
                  <Bed className="h-4 w-4" />
                  Admit Another Patient
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error banner */}
      {result?.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm">{result.error}</p>
        </div>
      )}

      {/* Prerequisite warnings */}
      {patients.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">No registered patients found</p>
          <p className="mt-1 text-xs text-amber-800">
            Register a patient first at{' '}
            <Link
              href="/dashboard/receptionist/patients/new"
              className="font-semibold underline"
            >
              Patient Registration
            </Link>
            .
          </p>
        </div>
      )}

      {doctors.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">No active eligible doctors found</p>
          <p className="mt-1 text-xs text-amber-800">
            An attending doctor must be an active DOCTOR account assigned to an
            active department in staff profiles.
          </p>
        </div>
      )}

      {totalAvailableBeds === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">No AVAILABLE beds in active wards</p>
          <p className="mt-1 text-xs text-amber-800">
            Only beds with status AVAILABLE in active wards can be allocated for
            admission. Check{' '}
            <Link
              href="/dashboard/receptionist/beds"
              className="font-semibold underline"
            >
              Bed Availability
            </Link>
            .
          </p>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        autoComplete="off"
        aria-busy={pending}
        className="space-y-5"
      >
        <fieldset
          disabled={pending || result?.success === true || prerequisitesMissing}
          className="min-w-0 space-y-5 disabled:opacity-70"
        >
          {/* Section 1: Registered Patient */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-teal-50 text-teal-700">
                <UserRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">1. Select Registered Patient</h2>
                <p className="text-xs text-muted-foreground">
                  Search by patient name, MRN, or phone. Currently admitted
                  patients cannot be admitted twice.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="patient_search" className={labelClass}>
                  Filter Patients
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="patient_search"
                    type="search"
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    placeholder="Type name, MRN, or phone..."
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="patient_id" className={labelClass}>
                  Registered Patient *
                </label>
                <select
                  id="patient_id"
                  name="patient_id"
                  required
                  value={selectedPatientId}
                  onChange={(e) => {
                    setSelectedPatientId(e.target.value)
                    setResult(null)
                  }}
                  className={inputClass}
                >
                  <option value="">
                    {filteredPatients.length === 0
                      ? 'No matching patients'
                      : `Select patient (${filteredPatients.length})`}
                  </option>
                  {filteredPatients.map((pt) => (
                    <option
                      key={pt.id}
                      value={pt.id}
                      disabled={pt.is_currently_admitted}
                    >
                      {pt.full_name} — {pt.mrn}
                      {pt.is_currently_admitted ? ' [Already Admitted]' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedPatient && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs">
                <div>
                  <span className="font-semibold text-teal-950">
                    {selectedPatient.full_name}
                  </span>
                  <span className="mx-2 text-teal-600">·</span>
                  <span className="font-mono text-teal-800">
                    {selectedPatient.mrn}
                  </span>
                </div>
                <span className="text-teal-800">{selectedPatient.phone}</span>
              </div>
            )}
          </section>

          {/* Section 2: Attending Doctor */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-sky-50 text-sky-700">
                <Stethoscope className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">2. Assign Attending Doctor</h2>
                <p className="text-xs text-muted-foreground">
                  The assigned doctor manages clinical care and discharge
                  authorization for this admission.
                </p>
              </div>
            </div>

            <div className="max-w-lg">
              <label htmlFor="doctor_id" className={labelClass}>
                Eligible Doctor *
              </label>
              <select
                id="doctor_id"
                name="doctor_id"
                required
                value={selectedDoctorId}
                onChange={(e) => {
                  setSelectedDoctorId(e.target.value)
                  setResult(null)
                }}
                className={inputClass}
              >
                <option value="">Select attending doctor</option>
                {doctors.map((doc) => (
                  <option key={doc.doctor_id} value={doc.doctor_id}>
                    Dr. {doc.doctor_name} — {doc.department_name}
                    {doc.specialization ? ` (${doc.specialization})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Section 3: Active Ward & Available Bed */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-emerald-50 text-emerald-700">
                <Bed className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">
                  3. Select Active Ward &amp; Available Bed
                </h2>
                <p className="text-xs text-muted-foreground">
                  Only AVAILABLE beds in active wards are selectable. Bed status
                  transitions to OCCUPIED automatically on admission.
                </p>
              </div>
            </div>

            <div className="max-w-lg">
              <label htmlFor="ward_id" className={labelClass}>
                Active Ward *
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <select
                  id="ward_id"
                  name="ward_id"
                  required
                  value={selectedWardId}
                  onChange={(e) => {
                    setSelectedWardId(e.target.value)
                    setSelectedBedId('')
                    setResult(null)
                  }}
                  className={`${inputClass} pl-9`}
                >
                  <option value="">Select active ward</option>
                  {wards.map((ward) => (
                    <option
                      key={ward.id}
                      value={ward.id}
                      disabled={ward.available_beds.length === 0}
                    >
                      {ward.name} — {ward.department_name} (
                      {ward.available_beds.length} available)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-5">
              {!selectedWard ? (
                <div className="rounded-xl border border-dashed border-border bg-slate-50/70 p-6 text-center text-sm text-muted-foreground">
                  Select an active ward above to pick an available bed.
                </div>
              ) : selectedWard.available_beds.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  No AVAILABLE beds in {selectedWard.name}. Please choose
                  another ward.
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Available beds in{' '}
                      <strong className="text-foreground">
                        {selectedWard.name}
                      </strong>
                      {selectedWard.floor ? ` (${selectedWard.floor})` : ''}
                    </span>
                    <span className="font-semibold text-emerald-700">
                      {selectedWard.available_beds.length} bed(s) ready
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {selectedWard.available_beds.map((bed) => {
                      const isSelected = selectedBedId === bed.id
                      return (
                        <button
                          key={bed.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedBedId(bed.id)
                            setResult(null)
                          }}
                          className={`flex flex-col items-center justify-center rounded-xl border px-3 py-3 text-xs font-semibold transition-all ${
                            isSelected
                              ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                              : 'border-emerald-200 bg-emerald-50/60 text-[#0F172A] hover:border-teal-600 hover:bg-teal-50'
                          }`}
                        >
                          <span className="font-mono text-sm">
                            {bed.bed_number}
                          </span>
                          <span
                            className={`mt-0.5 text-[10px] font-medium ${
                              isSelected
                                ? 'text-teal-100'
                                : 'text-muted-foreground'
                            }`}
                          >
                            {formatLabel(bed.bed_type)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 4: Admission Reason */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-purple-50 text-purple-700">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">4. Admission Reason</h2>
                <p className="text-xs text-muted-foreground">
                  Enter the clinical/administrative reason for inpatient
                  admission.
                </p>
              </div>
            </div>

            <label htmlFor="admission_reason" className={labelClass}>
              Reason for Admission *
            </label>
            <textarea
              id="admission_reason"
              name="admission_reason"
              required
              minLength={3}
              maxLength={1000}
              rows={3}
              value={admissionReason}
              onChange={(e) => setAdmissionReason(e.target.value)}
              placeholder="e.g., Acute chest pain requiring telemetry monitoring and inpatient evaluation..."
              className={inputClass}
            />
            <p className="mt-1.5 text-right text-xs text-muted-foreground">
              {admissionReason.length} / 1000 characters
            </p>
          </section>

          {/* Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Fields marked with * are required. Admission and bed allocation
              execute atomically.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={resetForm}
                disabled={pending}
                className="premium-button-outline inline-flex items-center gap-2 px-4 py-2.5 text-sm"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>

              <button
                type="submit"
                disabled={pending || result?.success === true}
                className="premium-button inline-flex items-center gap-2 px-5 py-2.5 text-sm"
              >
                {pending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Admitting Patient...
                  </>
                ) : (
                  <>
                    <Bed className="h-4 w-4" />
                    Confirm Admission
                  </>
                )}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
    </div>
  )
}
