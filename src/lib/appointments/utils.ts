import type {
  AppointmentRequestStatus,
  AppointmentStatus,
} from '@/types/database'

export const IST_TIMEZONE = 'Asia/Kolkata'
export const APPOINTMENT_SLOT_MINUTES = 30

export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

export const DAY_SHORT_NAMES = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const

export const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'SCHEDULED',
  'CONFIRMED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
]

export const APPOINTMENT_STATUS_META: Record<
  AppointmentStatus,
  {
    label: string
    badgeClass: string
    dotClass: string
  }
> = {
  SCHEDULED: {
    label: 'Scheduled',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClass: 'bg-sky-500',
  },
  CONFIRMED: {
    label: 'Confirmed',
    badgeClass: 'border-teal-200 bg-teal-50 text-teal-800',
    dotClass: 'bg-teal-600',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  COMPLETED: {
    label: 'Completed',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    dotClass: 'bg-rose-500',
  },
  NO_SHOW: {
    label: 'No-Show',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClass: 'bg-slate-500',
  },
}

export const APPOINTMENT_REQUEST_STATUSES: AppointmentRequestStatus[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
]

export const APPOINTMENT_REQUEST_STATUS_META: Record<
  AppointmentRequestStatus,
  {
    label: string
    badgeClass: string
    dotClass: string
  }
> = {
  PENDING: {
    label: 'Pending Verification',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  APPROVED: {
    label: 'Approved',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    dotClass: 'bg-rose-500',
  },
}

// ─── Asia/Kolkata Date & Time Helpers ─────────────────────────────────────────

export function getISTTodayDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970'
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'

  return `${year}-${month}-${day}`
}

export function getISTDateString(isoTimestamp: string): string {
  return getISTTodayDateString(new Date(isoTimestamp))
}

export function getISTTimeString(isoTimestamp: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(isoTimestamp))

  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00'
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00'

  return `${hour === '24' ? '00' : hour}:${minute}`
}

export function getISTDayRange(dateStr: string): {
  start: string
  end: string
} {
  return {
    start: `${dateStr}T00:00:00+05:30`,
    end: `${dateStr}T23:59:59.999+05:30`,
  }
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false
  }

  const [year, month, day] = dateStr.split('-').map(Number)
  const check = new Date(Date.UTC(year, month - 1, day))

  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  )
}

/**
 * Build an ISO-8601 timestamp with +05:30 offset from an IST date (YYYY-MM-DD)
 * and 24-hour time (HH:MM). Rejects impossible calendar dates such as 2026-02-30.
 */
export function buildISTTimestamp(
  dateStr: string,
  timeHHMM: string
): string | null {
  if (!isValidCalendarDate(dateStr)) {
    return null
  }

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeHHMM)) {
    return null
  }

  const timestamp = `${dateStr}T${timeHHMM}:00+05:30`
  if (!Number.isFinite(Date.parse(timestamp))) {
    return null
  }

  return timestamp
}

/**
 * Returns 0 (Sunday) through 6 (Saturday) matching PostgreSQL EXTRACT(DOW ...).
 */
export function getDayOfWeekFromDateString(dateStr: string): number | null {
  if (!isValidCalendarDate(dateStr)) {
    return null
  }

  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

export function formatISTDate(value: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00+05:30`)
    : new Date(value)

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: IST_TIMEZONE,
  }).format(date)
}

export function formatISTWeekdayDate(value: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00+05:30`)
    : new Date(value)

  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: IST_TIMEZONE,
  }).format(date)
}

export function formatISTTime(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST_TIMEZONE,
  }).format(new Date(isoTimestamp))
}

export function formatISTDateTime(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST_TIMEZONE,
  }).format(new Date(isoTimestamp))
}

export function formatTimeSlotLabel(timeStr: string): string {
  const [hoursStr, minutesStr] = timeStr.split(':')
  const hours = Number(hoursStr)
  const minutes = Number(minutesStr)

  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return timeStr
  }

  const suffix = hours >= 12 ? 'PM' : 'AM'
  const hour12 = hours % 12 === 0 ? 12 : hours % 12

  return `${String(hour12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`
}

// ─── Slot Generation Helpers ──────────────────────────────────────────────────

export type DoctorScheduleWindow = {
  id: string
  doctor_id: string
  department_id: string
  day_of_week: number
  start_time: string
  end_time: string
  slot_duration_minutes: number
  max_appointments: number
}

export type BookedSlotRecord = {
  doctor_id: string
  patient_id: string
  scheduled_at: string
  duration_minutes: number
}

export type SlotAvailabilityState =
  | 'available'
  | 'past'
  | 'doctor_booked'
  | 'patient_booked'
  | 'capacity_full'

export type GeneratedSlot = {
  time: string // HH:MM (24h IST)
  label: string // 09:30 AM
  scheduledAt: string // YYYY-MM-DDTHH:MM:00+05:30
  state: SlotAvailabilityState
}

export type ScheduleSlotGroup = {
  scheduleId: string
  startTime: string
  endTime: string
  label: string
  bookedCount: number
  maxAppointments: number
  remainingCapacity: number
  slots: GeneratedSlot[]
}

function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

function minutesToHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * Generate 30-minute IST schedule slots matching the exact validation rules
 * enforced by public.book_appointment in migration 020.
 */
export function generateScheduleSlotGroups(
  dateStr: string,
  doctorId: string,
  schedules: DoctorScheduleWindow[],
  bookedSlots: BookedSlotRecord[],
  selectedPatientId: string,
  nowMs: number
): ScheduleSlotGroup[] {
  const dow = getDayOfWeekFromDateString(dateStr)
  if (dow === null || !doctorId) {
    return []
  }

  const daySchedules = schedules
    .filter(
      (s) =>
        s.doctor_id === doctorId &&
        s.day_of_week === dow &&
        s.slot_duration_minutes === APPOINTMENT_SLOT_MINUTES
    )
    .sort((a, b) => a.start_time.localeCompare(b.start_time))

  return daySchedules.map((schedule) => {
    const startMins = timeToMinutes(schedule.start_time)
    const endMins = timeToMinutes(schedule.end_time)

    // Count active doctor appointments in this schedule window on this IST date
    const bookedCount = bookedSlots.filter((appt) => {
      if (appt.doctor_id !== doctorId) return false
      if (getISTDateString(appt.scheduled_at) !== dateStr) return false
      const apptMins = timeToMinutes(getISTTimeString(appt.scheduled_at))
      return apptMins >= startMins && apptMins < endMins
    }).length

    const capacityReached = bookedCount >= schedule.max_appointments
    const slots: GeneratedSlot[] = []

    for (
      let mins = startMins;
      mins + APPOINTMENT_SLOT_MINUTES <= endMins && mins + APPOINTMENT_SLOT_MINUTES < 24 * 60;
      mins += APPOINTMENT_SLOT_MINUTES
    ) {
      const time = minutesToHHMM(mins)
      const scheduledAt = buildISTTimestamp(dateStr, time)
      if (!scheduledAt) continue

      const slotStartMs = Date.parse(scheduledAt)
      const slotEndMs = slotStartMs + APPOINTMENT_SLOT_MINUTES * 60 * 1000

      let state: SlotAvailabilityState = 'available'

      if (slotStartMs <= nowMs) {
        state = 'past'
      } else {
        const doctorOverlap = bookedSlots.some((appt) => {
          if (appt.doctor_id !== doctorId) return false
          const existingStart = Date.parse(appt.scheduled_at)
          const existingEnd = existingStart + appt.duration_minutes * 60 * 1000
          return existingStart < slotEndMs && existingEnd > slotStartMs
        })

        const patientOverlap =
          Boolean(selectedPatientId) &&
          bookedSlots.some((appt) => {
            if (appt.patient_id !== selectedPatientId) return false
            const existingStart = Date.parse(appt.scheduled_at)
            const existingEnd = existingStart + appt.duration_minutes * 60 * 1000
            return existingStart < slotEndMs && existingEnd > slotStartMs
          })

        if (doctorOverlap) {
          state = 'doctor_booked'
        } else if (patientOverlap) {
          state = 'patient_booked'
        } else if (capacityReached) {
          state = 'capacity_full'
        }
      }

      slots.push({
        time,
        label: formatTimeSlotLabel(time),
        scheduledAt,
        state,
      })
    }

    return {
      scheduleId: schedule.id,
      startTime: schedule.start_time,
      endTime: schedule.end_time,
      label: `${formatTimeSlotLabel(schedule.start_time)} – ${formatTimeSlotLabel(schedule.end_time)}`,
      bookedCount,
      maxAppointments: schedule.max_appointments,
      remainingCapacity: Math.max(0, schedule.max_appointments - bookedCount),
      slots,
    }
  })
}

export function findNextScheduledDate(
  schedules: DoctorScheduleWindow[],
  fromDateStr: string
): string {
  if (!schedules.length || !isValidCalendarDate(fromDateStr)) {
    return fromDateStr
  }

  const activeDays = new Set(schedules.map((s) => s.day_of_week))
  const [year, month, day] = fromDateStr.split('-').map(Number)

  for (let offset = 0; offset < 7; offset++) {
    const candidate = new Date(Date.UTC(year, month - 1, day + offset))
    if (activeDays.has(candidate.getUTCDay())) {
      const y = candidate.getUTCFullYear()
      const m = String(candidate.getUTCMonth() + 1).padStart(2, '0')
      const d = String(candidate.getUTCDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    }
  }

  return fromDateStr
}

export function formatDoctorWeeklySummary(schedules: DoctorScheduleWindow[]): string {
  if (!schedules.length) {
    return 'No active schedule'
  }

  const days = Array.from(new Set(schedules.map((s) => s.day_of_week))).sort(
    (a, b) => a - b
  )
  return days.map((d) => DAY_SHORT_NAMES[d]).join(', ')
}
