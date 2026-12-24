'use client'

import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  UserRound,
  Stethoscope,
  CalendarDays,
  Clock,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  CalendarPlus,
  Search,
  Building2,
  ArrowRight,
  RotateCcw,
} from 'lucide-react'

import {
  bookAppointmentAction,
  type BookAppointmentResult,
} from '@/lib/appointments/actions'
import type {
  BookingDepartmentOption,
  BookingDoctorOption,
  BookingPatientOption,
} from '@/lib/appointments/queries'
import {
  DAY_NAMES,
  findNextScheduledDate,
  formatDoctorWeeklySummary,
  formatISTWeekdayDate,
  formatTimeSlotLabel,
  generateScheduleSlotGroups,
  getDayOfWeekFromDateString,
  type BookedSlotRecord,
} from '@/lib/appointments/utils'

const inputClass =
  'premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none'

const labelClass = 'mb-1.5 block text-sm font-medium'

type Props = {
  patients: BookingPatientOption[]
  doctors: BookingDoctorOption[]
  departments: BookingDepartmentOption[]
  bookedSlots: BookedSlotRecord[]
  todayIST: string
  serverNowIso: string
  initialPatientId?: string
}

export default function AppointmentBookingForm({
  patients,
  doctors,
  departments,
  bookedSlots,
  todayIST,
  serverNowIso,
  initialPatientId = '',
}: Props) {
  const router = useRouter()
  const submittingRef = useRef(false)

  const initialValidPatient = patients.some((p) => p.id === initialPatientId)
    ? initialPatientId
    : ''

  const [patientSearch, setPatientSearch] = useState('')
  const [selectedPatientId, setSelectedPatientId] =
    useState(initialValidPatient)
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('')
  const [selectedDoctorId, setSelectedDoctorId] = useState('')
  const [selectedDate, setSelectedDate] = useState(todayIST)
  const [selectedSlotTime, setSelectedSlotTime] = useState('')
  const [reason, setReason] = useState('')

  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<BookAppointmentResult | null>(null)
  const [bookedSummary, setBookedSummary] = useState<{
    patientName: string
    patientMrn: string
    doctorName: string
    departmentName: string
    dateLabel: string
    slotLabel: string
  } | null>(null)

  // Filtered patients by name, MRN, or phone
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

  // Filtered eligible doctors by selected department
  const filteredDoctors = useMemo(() => {
    if (!selectedDepartmentId) return doctors
    return doctors.filter((d) => d.department_id === selectedDepartmentId)
  }, [doctors, selectedDepartmentId])

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.doctor_id === selectedDoctorId) ?? null,
    [doctors, selectedDoctorId]
  )

  const nowMs = Date.parse(serverNowIso)

  const slotGroups = useMemo(() => {
    if (!selectedDoctor || !selectedDate) return []
    return generateScheduleSlotGroups(
      selectedDate,
      selectedDoctor.doctor_id,
      selectedDoctor.schedules,
      bookedSlots,
      selectedPatientId,
      nowMs
    )
  }, [selectedDoctor, selectedDate, bookedSlots, selectedPatientId, nowMs])

  const availableSlotCount = useMemo(
    () =>
      slotGroups.reduce(
        (sum, group) =>
          sum + group.slots.filter((s) => s.state === 'available').length,
        0
      ),
    [slotGroups]
  )

  function handleDepartmentChange(departmentId: string) {
    setSelectedDepartmentId(departmentId)
    setSelectedSlotTime('')
    setResult(null)

    if (
      selectedDoctor &&
      departmentId &&
      selectedDoctor.department_id !== departmentId
    ) {
      setSelectedDoctorId('')
    }
  }

  function handleDoctorChange(doctorId: string) {
    setSelectedDoctorId(doctorId)
    setSelectedSlotTime('')
    setResult(null)

    const doc = doctors.find((d) => d.doctor_id === doctorId)
    if (doc) {
      if (doc.department_id) {
        setSelectedDepartmentId(doc.department_id)
      }
      // If selected date has no schedule for this doctor, suggest their next working day
      const dow = getDayOfWeekFromDateString(selectedDate)
      const worksOnDate =
        dow !== null && doc.schedules.some((s) => s.day_of_week === dow)
      if (!worksOnDate) {
        const nextDate = findNextScheduledDate(doc.schedules, todayIST)
        setSelectedDate(nextDate)
      }
    }
  }

  function handleDateChange(newDate: string) {
    setSelectedDate(newDate)
    setSelectedSlotTime('')
    setResult(null)
  }

  function handlePatientChange(patientId: string) {
    setSelectedPatientId(patientId)
    setSelectedSlotTime('')
    setResult(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current || result?.success) {
      return
    }

    if (!selectedPatientId) {
      setResult({ error: 'Please select a registered patient.' })
      return
    }

    if (!selectedDoctorId) {
      setResult({ error: 'Please select an eligible doctor.' })
      return
    }

    if (!selectedDate) {
      setResult({ error: 'Please select an appointment date.' })
      return
    }

    if (!selectedSlotTime) {
      setResult({ error: 'Please select an available 30-minute time slot.' })
      return
    }

    const formData = new FormData()
    formData.set('patient_id', selectedPatientId)
    formData.set('doctor_id', selectedDoctorId)
    formData.set('appointment_date', selectedDate)
    formData.set('slot_time', selectedSlotTime)
    formData.set('reason', reason)

    submittingRef.current = true
    setPending(true)
    setResult(null)

    try {
      const response = await bookAppointmentAction(formData)
      setResult(response)

      if (response.success && selectedPatient && selectedDoctor) {
        setBookedSummary({
          patientName: selectedPatient.full_name,
          patientMrn: selectedPatient.mrn,
          doctorName: selectedDoctor.doctor_name,
          departmentName: selectedDoctor.department_name,
          dateLabel: formatISTWeekdayDate(selectedDate),
          slotLabel: formatTimeSlotLabel(selectedSlotTime),
        })
        router.refresh()
      }
    } catch {
      setResult({
        error:
          'Booking could not be confirmed. Please check the appointments list before retrying.',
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
    setSelectedDepartmentId('')
    setSelectedDoctorId('')
    setSelectedDate(todayIST)
    setSelectedSlotTime('')
    setReason('')
    setResult(null)
    setBookedSummary(null)
    router.refresh()
  }

  const selectedDayOfWeek = getDayOfWeekFromDateString(selectedDate)

  return (
    <div className="space-y-5">
      {/* Success state */}
      {result?.success && bookedSummary && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-5"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
            <div className="space-y-2">
              <h2 className="font-semibold text-emerald-900">
                Appointment booked successfully
              </h2>
              <p className="text-sm text-emerald-800">
                <span className="font-semibold">
                  {bookedSummary.patientName}
                </span>{' '}
                ({bookedSummary.patientMrn}) scheduled with{' '}
                <span className="font-semibold">
                  Dr. {bookedSummary.doctorName}
                </span>{' '}
                ({bookedSummary.departmentName}) on{' '}
                <span className="font-semibold">{bookedSummary.dateLabel}</span>{' '}
                at{' '}
                <span className="font-semibold">
                  {bookedSummary.slotLabel} IST
                </span>
                .
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/dashboard/receptionist/appointments"
                  className="premium-button inline-flex items-center gap-2 px-4 py-2 text-sm"
                >
                  View Appointments
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <button
                  type="button"
                  onClick={resetForm}
                  className="premium-button-outline inline-flex items-center gap-2 px-4 py-2 text-sm"
                >
                  <CalendarPlus className="h-4 w-4" />
                  Book Another Appointment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error state */}
      {result?.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm">{result.error}</p>
        </div>
      )}

      {/* No patients or no eligible doctors prerequisites */}
      {patients.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">No registered patients found</p>
          <p className="mt-1 text-xs text-amber-800">
            Register a patient first before booking an appointment.{' '}
            <Link
              href="/dashboard/receptionist/patients/new"
              className="font-semibold underline"
            >
              Go to Patient Registration
            </Link>
          </p>
        </div>
      )}

      {doctors.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">
            No eligible doctors with active 30-minute schedules
          </p>
          <p className="mt-1 text-xs text-amber-800">
            Appointments require an active doctor assigned to an active
            department with at least one active 30-minute schedule window.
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
          disabled={
            pending ||
            result?.success === true ||
            patients.length === 0 ||
            doctors.length === 0
          }
          className="min-w-0 space-y-5 disabled:opacity-70"
        >
          {/* Section 1: Select Registered Patient */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-teal-50 text-teal-700">
                <UserRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">1. Select Registered Patient</h2>
                <p className="text-xs text-muted-foreground">
                  Search by patient name, MRN, or phone number.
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
                  onChange={(e) => handlePatientChange(e.target.value)}
                  className={inputClass}
                >
                  <option value="">
                    {filteredPatients.length === 0
                      ? 'No matching patients'
                      : `Select patient (${filteredPatients.length} available)`}
                  </option>
                  {filteredPatients.map((patient) => (
                    <option key={patient.id} value={patient.id}>
                      {patient.full_name} — {patient.mrn} ({patient.phone})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedPatient && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs">
                <div>
                  <span className="font-semibold text-teal-900">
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

          {/* Section 2: Department & Eligible Doctor */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-sky-50 text-sky-700">
                <Stethoscope className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">
                  2. Select Department &amp; Eligible Doctor
                </h2>
                <p className="text-xs text-muted-foreground">
                  Only active doctors with verified schedules are shown.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="department_id" className={labelClass}>
                  Department
                </label>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <select
                    id="department_id"
                    value={selectedDepartmentId}
                    onChange={(e) => handleDepartmentChange(e.target.value)}
                    className={`${inputClass} pl-9`}
                  >
                    <option value="">All Active Departments</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="doctor_id" className={labelClass}>
                  Eligible Doctor *
                </label>
                <select
                  id="doctor_id"
                  name="doctor_id"
                  required
                  value={selectedDoctorId}
                  onChange={(e) => handleDoctorChange(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Select a doctor</option>
                  {filteredDoctors.map((doc) => (
                    <option key={doc.doctor_id} value={doc.doctor_id}>
                      Dr. {doc.doctor_name} — {doc.department_name}
                      {doc.specialization ? ` (${doc.specialization})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedDoctor && (
              <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    Dr. {selectedDoctor.doctor_name} ·{' '}
                    {selectedDoctor.department_name}
                  </p>
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-medium text-sky-800 shadow-xs">
                    Working days:{' '}
                    {formatDoctorWeeklySummary(selectedDoctor.schedules)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {selectedDoctor.schedules.map((sched) => (
                    <span
                      key={sched.id}
                      className="rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-[11px] text-sky-900"
                    >
                      {DAY_NAMES[sched.day_of_week]}:{' '}
                      {formatTimeSlotLabel(sched.start_time)} –{' '}
                      {formatTimeSlotLabel(sched.end_time)} (max{' '}
                      {sched.max_appointments})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Section 3: Appointment Date & Schedule Slot (IST) */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-orange-50 text-orange-700">
                <CalendarDays className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">
                  3. Appointment Date &amp; Schedule Slot (IST)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Choose a future 30-minute slot in Asia/Kolkata timezone.
                </p>
              </div>
            </div>

            <div className="max-w-xs">
              <label htmlFor="appointment_date" className={labelClass}>
                Appointment Date *
              </label>
              <input
                id="appointment_date"
                name="appointment_date"
                type="date"
                required
                min={todayIST}
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="mt-5">
              {!selectedDoctor ? (
                <div className="rounded-xl border border-dashed border-border bg-slate-50/70 p-6 text-center text-sm text-muted-foreground">
                  Select an eligible doctor above to view available 30-minute
                  schedule slots.
                </div>
              ) : slotGroups.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <p className="font-semibold">
                    No schedule on{' '}
                    {selectedDayOfWeek !== null
                      ? DAY_NAMES[selectedDayOfWeek]
                      : 'selected date'}{' '}
                    ({formatISTWeekdayDate(selectedDate)})
                  </p>
                  <p className="mt-1 text-xs text-amber-800">
                    Dr. {selectedDoctor.doctor_name} is available on:{' '}
                    <span className="font-semibold">
                      {formatDoctorWeeklySummary(selectedDoctor.schedules)}
                    </span>
                    . Please choose another date.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {slotGroups.map((group) => (
                    <div
                      key={group.scheduleId}
                      className="rounded-xl border border-border bg-slate-50/50 p-4"
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                          <Clock className="h-4 w-4 text-teal-700" />
                          <span>Session: {group.label}</span>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            group.remainingCapacity === 0
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-teal-100 text-teal-800'
                          }`}
                        >
                          {group.bookedCount} / {group.maxAppointments} booked
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                        {group.slots.map((slot) => {
                          const isSelected = selectedSlotTime === slot.time
                          const isAvailable = slot.state === 'available'

                          const statusHint =
                            slot.state === 'doctor_booked'
                              ? 'Booked'
                              : slot.state === 'patient_booked'
                                ? 'Patient Busy'
                                : slot.state === 'past'
                                  ? 'Passed'
                                  : slot.state === 'capacity_full'
                                    ? 'Full'
                                    : null

                          return (
                            <button
                              key={slot.time}
                              type="button"
                              disabled={!isAvailable}
                              aria-pressed={isSelected}
                              onClick={() => {
                                setSelectedSlotTime(slot.time)
                                setResult(null)
                              }}
                              className={`flex flex-col items-center justify-center rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all ${
                                isSelected
                                  ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                                  : isAvailable
                                    ? 'border-border bg-white text-[#0F172A] hover:border-teal-600 hover:bg-teal-50'
                                    : 'border-slate-200 bg-slate-100 text-slate-400'
                              }`}
                            >
                              <span>{slot.label}</span>
                              {statusHint && (
                                <span className="mt-0.5 text-[10px] font-medium">
                                  {statusHint}
                                </span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}

                  {availableSlotCount === 0 && (
                    <p className="text-xs font-medium text-amber-800">
                      All slots for this date are either in the past, booked, or
                      at session capacity. Please select another date.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Section 4: Consultation Reason */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-purple-50 text-purple-700">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">4. Consultation Reason</h2>
                <p className="text-xs text-muted-foreground">
                  Optional summary of the patient&apos;s chief complaint or
                  visit purpose.
                </p>
              </div>
            </div>

            <label htmlFor="reason" className={labelClass}>
              Reason for Visit
            </label>
            <textarea
              id="reason"
              name="reason"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Routine cardiology follow-up, chest discomfort, blood pressure review..."
              className={inputClass}
            />
            <p className="mt-1.5 text-right text-xs text-muted-foreground">
              {reason.length} / 500 characters
            </p>
          </section>

          {/* Form controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Fields marked with * are required. All times are stored with IST
              (+05:30) offset.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={resetForm}
                disabled={pending}
                className="premium-button-outline inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>

              <button
                type="submit"
                disabled={pending || result?.success === true}
                className="premium-button inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm"
              >
                {pending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Booking Appointment...
                  </>
                ) : (
                  <>
                    <CalendarPlus className="h-4 w-4" />
                    Confirm Booking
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
