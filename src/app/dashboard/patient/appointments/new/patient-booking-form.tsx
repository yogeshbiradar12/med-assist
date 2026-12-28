'use client'

import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  Loader2,
  RotateCcw,
  Stethoscope,
  UserRound,
} from 'lucide-react'

import {
  submitPatientAppointmentRequestAction,
  type SubmitAppointmentRequestResult,
} from '@/lib/appointments/actions'
import type {
  BookingDepartmentOption,
  BookingDoctorOption,
  LinkedPatientSummary,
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
  patient: LinkedPatientSummary
  doctors: BookingDoctorOption[]
  departments: BookingDepartmentOption[]
  bookedSlots: BookedSlotRecord[]
  ownPendingRequestSlots: string[]
  pendingRequestCount: number
  todayIST: string
  serverNowIso: string
}

export default function PatientBookingForm({
  patient,
  doctors,
  departments,
  bookedSlots,
  ownPendingRequestSlots,
  pendingRequestCount,
  todayIST,
  serverNowIso,
}: Props) {
  const router = useRouter()
  const submittingRef = useRef(false)

  const [selectedDepartmentId, setSelectedDepartmentId] = useState('')
  const [selectedDoctorId, setSelectedDoctorId] = useState('')
  const [selectedDate, setSelectedDate] = useState(todayIST)
  const [selectedSlotTime, setSelectedSlotTime] = useState('')
  const [reason, setReason] = useState('')

  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<SubmitAppointmentRequestResult | null>(
    null
  )
  const [submittedSummary, setSubmittedSummary] = useState<{
    doctorName: string
    departmentName: string
    dateLabel: string
    slotLabel: string
  } | null>(null)

  const filteredDoctors = useMemo(() => {
    if (!selectedDepartmentId) return doctors
    return doctors.filter((d) => d.department_id === selectedDepartmentId)
  }, [doctors, selectedDepartmentId])

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.doctor_id === selectedDoctorId) ?? null,
    [doctors, selectedDoctorId]
  )

  const ownPendingMsSet = useMemo(
    () => new Set(ownPendingRequestSlots.map((ts) => Date.parse(ts))),
    [ownPendingRequestSlots]
  )

  const nowMs = Date.parse(serverNowIso)

  const slotGroups = useMemo(() => {
    if (!selectedDoctor || !selectedDate) return []
    return generateScheduleSlotGroups(
      selectedDate,
      selectedDoctor.doctor_id,
      selectedDoctor.schedules,
      bookedSlots,
      patient.id,
      nowMs
    )
  }, [selectedDoctor, selectedDate, bookedSlots, patient.id, nowMs])

  const availableSlotCount = useMemo(
    () =>
      slotGroups.reduce(
        (sum, group) =>
          sum +
          group.slots.filter(
            (s) =>
              s.state === 'available' &&
              !ownPendingMsSet.has(Date.parse(s.scheduledAt))
          ).length,
        0
      ),
    [slotGroups, ownPendingMsSet]
  )

  const atPendingLimit = pendingRequestCount >= 5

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current || result?.success) {
      return
    }

    if (!selectedDoctorId) {
      setResult({ error: 'Please select a doctor.' })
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

    if (reason.trim().length < 3) {
      setResult({
        error:
          'Please provide a brief reason for your consultation (at least 3 characters).',
      })
      return
    }

    const formData = new FormData()
    formData.set('doctor_id', selectedDoctorId)
    formData.set('appointment_date', selectedDate)
    formData.set('slot_time', selectedSlotTime)
    formData.set('reason', reason.trim())

    submittingRef.current = true
    setPending(true)
    setResult(null)

    try {
      const response = await submitPatientAppointmentRequestAction(formData)
      setResult(response)

      if (response.success && selectedDoctor) {
        setSubmittedSummary({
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
          'Unable to submit your request right now. Please check your appointments page before retrying.',
      })
    } finally {
      submittingRef.current = false
      setPending(false)
    }
  }

  function resetForm() {
    if (submittingRef.current) return
    setSelectedDepartmentId('')
    setSelectedDoctorId('')
    setSelectedDate(todayIST)
    setSelectedSlotTime('')
    setReason('')
    setResult(null)
    setSubmittedSummary(null)
    router.refresh()
  }

  const selectedDayOfWeek = getDayOfWeekFromDateString(selectedDate)

  return (
    <div className="space-y-5">
      {/* Success State */}
      {result?.success && submittedSummary && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-5"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
            <div className="space-y-2">
              <h2 className="font-semibold text-emerald-900">
                Appointment request submitted for verification
              </h2>
              <p className="text-sm text-emerald-800">
                Your request with{' '}
                <span className="font-semibold">
                  Dr. {submittedSummary.doctorName}
                </span>{' '}
                ({submittedSummary.departmentName}) on{' '}
                <span className="font-semibold">
                  {submittedSummary.dateLabel}
                </span>{' '}
                at{' '}
                <span className="font-semibold">
                  {submittedSummary.slotLabel} IST
                </span>{' '}
                is now <span className="font-semibold">Pending Verification</span>
                . Hospital reception will review and confirm your slot.
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/dashboard/patient/appointments"
                  className="premium-button inline-flex items-center gap-2 px-4 py-2 text-sm"
                >
                  View My Appointments
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <button
                  type="button"
                  onClick={resetForm}
                  className="premium-button-outline inline-flex items-center gap-2 px-4 py-2 text-sm"
                >
                  <CalendarPlus className="h-4 w-4" />
                  Submit Another Request
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error State */}
      {result?.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm">{result.error}</p>
        </div>
      )}

      {/* Pending Limit Warning */}
      {atPendingLimit && !result?.success && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Pending request limit reached (5/5)</p>
          <p className="mt-1 text-xs text-amber-800">
            You already have 5 appointment requests waiting for reception
            verification. Please wait for reception review before submitting
            additional requests.
          </p>
        </div>
      )}

      {/* No Eligible Doctors Notice */}
      {doctors.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">
            No doctors with active booking schedules available right now
          </p>
          <p className="mt-1 text-xs text-amber-800">
            Please check back later or contact hospital reception directly to
            arrange your consultation.
          </p>
        </div>
      )}

      {/* Verification Policy Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
        <p className="leading-relaxed">
          <strong>Reception verification required:</strong> Submitting a request
          does not immediately reserve the slot. Once verified and approved by
          hospital reception, your appointment status will update to{' '}
          <strong>Confirmed</strong>. If a slot fills before review, reception
          will notify you so you can select another time.
        </p>
      </div>

      {/* Linked Patient Record (Read-Only, Derived Server-Side) */}
      <div className="premium-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <UserRound className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Booking For (Verified Linked Record)
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[#0F172A]">
                {patient.full_name}
              </p>
            </div>
          </div>
          <span className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1 font-mono text-xs font-bold text-teal-900">
            MRN: {patient.mrn}
          </span>
        </div>
      </div>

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
            doctors.length === 0 ||
            atPendingLimit
          }
          className="min-w-0 space-y-5 disabled:opacity-70"
        >
          {/* Section 1: Department & Doctor */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-sky-50 text-sky-700">
                <Stethoscope className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">
                  1. Select Department &amp; Doctor
                </h2>
                <p className="text-xs text-muted-foreground">
                  Choose a department and an active doctor with scheduled
                  consultation hours.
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
                  Doctor *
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
                      {formatTimeSlotLabel(sched.end_time)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Section 2: Preferred Date & Available Time Slot */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-orange-50 text-orange-700">
                <CalendarDays className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">
                  2. Preferred Date &amp; Time Slot (IST)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Choose a future 30-minute consultation slot in Asia/Kolkata
                  timezone.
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
                  Select a doctor above to view available 30-minute time slots.
                </div>
              ) : slotGroups.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <p className="font-semibold">
                    No consultation hours on{' '}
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
                    . Please pick another date.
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
                          {group.remainingCapacity === 0
                            ? 'Session Full'
                            : `${group.remainingCapacity} slots remaining`}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                        {group.slots.map((slot) => {
                          const isPendingOwn = ownPendingMsSet.has(
                            Date.parse(slot.scheduledAt)
                          )
                          const isSelected = selectedSlotTime === slot.time
                          const isAvailable =
                            slot.state === 'available' && !isPendingOwn

                          const statusHint = isPendingOwn
                            ? 'Requested'
                            : slot.state === 'doctor_booked'
                              ? 'Booked'
                              : slot.state === 'patient_booked'
                                ? 'Your Appt'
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
                                    : isPendingOwn
                                      ? 'border-amber-200 bg-amber-50 text-amber-800'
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
                      All slots for this date are unavailable. Please choose
                      another date.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Section 3: Reason for Consultation */}
          <section className="premium-card p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-purple-50 text-purple-700">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold">3. Reason for Consultation</h2>
                <p className="text-xs text-muted-foreground">
                  Briefly describe your symptoms or visit purpose to help
                  reception and your doctor prepare.
                </p>
              </div>
            </div>

            <label htmlFor="reason" className={labelClass}>
              Consultation Reason *
            </label>
            <textarea
              id="reason"
              name="reason"
              required
              minLength={3}
              maxLength={500}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Follow-up for blood pressure review, persistent cough for 4 days, routine check-up..."
              className={inputClass}
            />
            <p className="mt-1.5 text-right text-xs text-muted-foreground">
              {reason.length} / 500 characters
            </p>
          </section>

          {/* Form Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Fields marked with * are required. Times are in IST (Asia/Kolkata).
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
                    Submitting Request...
                  </>
                ) : (
                  <>
                    <CalendarPlus className="h-4 w-4" />
                    Submit Appointment Request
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
