import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type {
  AppointmentRequestStatus,
  AppointmentRequestSummary,
  AppointmentStatus,
  AppointmentSummary,
  UserRole,
} from '@/types/database'
import {
  APPOINTMENT_REQUEST_STATUSES,
  APPOINTMENT_SLOT_MINUTES,
  APPOINTMENT_STATUSES,
  getISTDateString,
  getISTDayRange,
  getISTTodayDateString,
  isValidCalendarDate,
  type BookedSlotRecord,
  type DoctorScheduleWindow,
} from './utils'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const APPOINTMENT_VIEW_ROLES: UserRole[] = [
  'ADMIN',
  'RECEPTIONIST',
  'DOCTOR',
  'PATIENT',
]

export type AppointmentFilters = {
  search?: string
  date?: string
  doctorId?: string
  status?: string
}

export type BookingPatientOption = {
  id: string
  mrn: string
  full_name: string
  phone: string
}

export type BookingDoctorOption = {
  doctor_id: string
  doctor_name: string
  department_id: string
  department_name: string
  specialization: string | null
  schedules: DoctorScheduleWindow[]
}

export type BookingDepartmentOption = {
  id: string
  name: string
}

export type BookingFormData = {
  patients: BookingPatientOption[]
  doctors: BookingDoctorOption[]
  departments: BookingDepartmentOption[]
  bookedSlots: BookedSlotRecord[]
  todayIST: string
  serverNowIso: string
}

export type LinkedPatientSummary = {
  id: string
  mrn: string
  full_name: string
}

export type PatientPortalAppointmentsData = {
  linkedPatient: LinkedPatientSummary | null
  upcoming: AppointmentSummary[]
  previous: AppointmentSummary[]
  totalCount: number
  serverNowIso: string
}

// ─── Retrieve Role-Scoped Appointments via RPC ────────────────────────────────

export async function getAppointments(filters: AppointmentFilters = {}) {
  const user = await getCurrentUser()

  if (!user || !APPOINTMENT_VIEW_ROLES.includes(user.profile.role)) {
    throw new Error('Appointment access denied.')
  }

  const supabase = await createClient()

  const { data, error } = await supabase.rpc('get_appointments')

  if (error) {
    console.error('Appointment listing query failed:', {
      code: error.code,
    })
    throw new Error('Unable to load appointments.')
  }

  const allAppointments: AppointmentSummary[] = data ?? []

  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()
  const safeDate =
    filters.date && isValidCalendarDate(filters.date.trim())
      ? filters.date.trim()
      : ''
  const safeDoctorId =
    filters.doctorId && UUID_PATTERN.test(filters.doctorId.trim())
      ? filters.doctorId.trim()
      : ''
  const safeStatus =
    filters.status &&
    APPOINTMENT_STATUSES.includes(filters.status as AppointmentStatus)
      ? (filters.status as AppointmentStatus)
      : ''

  const filtered = allAppointments.filter((appt) => {
    if (safeSearch) {
      const matchesName = appt.patient_name.toLowerCase().includes(safeSearch)
      const matchesMrn = appt.patient_mrn.toLowerCase().includes(safeSearch)
      const matchesDoctor = appt.doctor_name.toLowerCase().includes(safeSearch)
      const matchesDept = appt.department_name.toLowerCase().includes(safeSearch)
      if (!matchesName && !matchesMrn && !matchesDoctor && !matchesDept) {
        return false
      }
    }

    if (safeDate && getISTDateString(appt.scheduled_at) !== safeDate) {
      return false
    }

    if (safeDoctorId && appt.doctor_id !== safeDoctorId) {
      return false
    }

    if (safeStatus && appt.status !== safeStatus) {
      return false
    }

    return true
  })

  return {
    appointments: filtered,
    allAppointments,
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      date: safeDate,
      doctorId: safeDoctorId,
      status: safeStatus,
    },
  }
}

// ─── Retrieve Eligible Booking Doctors via RPC ────────────────────────────────

export async function getBookingDoctors() {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canManageAppointments.includes(user.profile.role)) {
    throw new Error('Booking doctor directory access denied.')
  }

  const supabase = await createClient()

  const { data, error } = await supabase.rpc('get_booking_doctors')

  if (error) {
    console.error('Eligible booking doctors query failed:', {
      code: error.code,
    })
    throw new Error('Unable to load eligible doctors.')
  }

  return data ?? []
}

// ─── Retrieve Booking Form Data (Patients, Eligible Doctors, Schedules, Slots)

export async function getBookingFormData(
  preselectedPatientId?: string
): Promise<BookingFormData> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canManageAppointments.includes(user.profile.role)) {
    throw new Error('Appointment booking access denied.')
  }

  const supabase = await createClient()
  const now = new Date()
  const todayIST = getISTTodayDateString(now)
  const { start: todayStartIST } = getISTDayRange(todayIST)

  const [doctorsResult, patientsResult, bookedResult] = await Promise.all([
    supabase.rpc('get_booking_doctors'),
    supabase
      .from('patients')
      .select('id, mrn, full_name, phone')
      .order('created_at', { ascending: false })
      .limit(500),
    supabase
      .from('appointments')
      .select('doctor_id, patient_id, scheduled_at, duration_minutes')
      .gte('scheduled_at', todayStartIST)
      .not('status', 'in', '(CANCELLED,NO_SHOW)'),
  ])

  if (doctorsResult.error) {
    console.error('Booking doctors lookup failed:', {
      code: doctorsResult.error.code,
    })
    throw new Error('Unable to load eligible doctors.')
  }

  if (patientsResult.error) {
    console.error('Patients lookup for booking failed:', {
      code: patientsResult.error.code,
    })
    throw new Error('Unable to load registered patients.')
  }

  if (bookedResult.error) {
    console.error('Booked slots lookup failed:', {
      code: bookedResult.error.code,
    })
    throw new Error('Unable to load appointment availability.')
  }

  const patients: BookingPatientOption[] = patientsResult.data ?? []

  // Ensure a preselected patient is present even if beyond the latest 500
  if (
    preselectedPatientId &&
    UUID_PATTERN.test(preselectedPatientId) &&
    !patients.some((p) => p.id === preselectedPatientId)
  ) {
    const { data: singlePatient } = await supabase
      .from('patients')
      .select('id, mrn, full_name, phone')
      .eq('id', preselectedPatientId)
      .maybeSingle()

    if (singlePatient) {
      patients.unshift(singlePatient)
    }
  }

  const rawDoctors = doctorsResult.data ?? []
  const doctorIds = rawDoctors.map((d) => d.doctor_id)

  let staffRows: {
    user_id: string
    department_id: string | null
    specialization: string | null
  }[] = []
  let scheduleRows: DoctorScheduleWindow[] = []

  if (doctorIds.length > 0) {
    const [staffResult, scheduleResult] = await Promise.all([
      supabase
        .from('staff_profiles')
        .select('user_id, department_id, specialization')
        .in('user_id', doctorIds),
      supabase
        .from('doctor_schedules')
        .select(
          'id, doctor_id, department_id, day_of_week, start_time, end_time, slot_duration_minutes, max_appointments'
        )
        .in('doctor_id', doctorIds)
        .eq('is_active', true)
        .eq('slot_duration_minutes', APPOINTMENT_SLOT_MINUTES)
        .order('day_of_week', { ascending: true })
        .order('start_time', { ascending: true }),
    ])

    if (staffResult.error) {
      console.error('Staff department lookup failed:', {
        code: staffResult.error.code,
      })
      throw new Error('Unable to load doctor department assignments.')
    }

    if (scheduleResult.error) {
      console.error('Doctor schedules lookup failed:', {
        code: scheduleResult.error.code,
      })
      throw new Error('Unable to load doctor schedules.')
    }

    staffRows = staffResult.data ?? []
    scheduleRows = scheduleResult.data ?? []
  }

  const staffMap = new Map(staffRows.map((row) => [row.user_id, row]))
  const departmentMap = new Map<string, string>()

  const doctors: BookingDoctorOption[] = rawDoctors
    .map((doc) => {
      const staff = staffMap.get(doc.doctor_id)
      const departmentId = staff?.department_id ?? ''

      if (departmentId) {
        departmentMap.set(departmentId, doc.department_name)
      }

      const doctorSchedules = scheduleRows.filter(
        (s) =>
          s.doctor_id === doc.doctor_id &&
          (!departmentId || s.department_id === departmentId)
      )

      return {
        doctor_id: doc.doctor_id,
        doctor_name: doc.doctor_name,
        department_id: departmentId,
        department_name: doc.department_name,
        specialization: staff?.specialization ?? null,
        schedules: doctorSchedules,
      }
    })
    .filter((doc) => doc.schedules.length > 0)

  const departments: BookingDepartmentOption[] = Array.from(
    departmentMap.entries()
  )
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return {
    patients,
    doctors,
    departments,
    bookedSlots: bookedResult.data ?? [],
    todayIST,
    serverNowIso: now.toISOString(),
  }
}

// ─── Patient Portal Appointments ──────────────────────────────────────────────

export async function getPatientPortalAppointments(): Promise<PatientPortalAppointmentsData> {
  const user = await getCurrentUser()

  if (
    !user ||
    (user.profile.role !== 'PATIENT' && user.profile.role !== 'ADMIN')
  ) {
    throw new Error('Patient appointment access denied.')
  }

  const supabase = await createClient()
  const now = new Date()
  const nowMs = now.getTime()

  const { data: patientRecord, error: patientError } = await supabase
    .from('patients')
    .select('id, mrn, full_name')
    .eq('user_id', user.id)
    .maybeSingle()

  if (patientError) {
    console.error('Patient record lookup failed:', {
      code: patientError.code,
    })
    throw new Error('Unable to verify your patient record.')
  }

  if (!patientRecord) {
    return {
      linkedPatient: null,
      upcoming: [],
      previous: [],
      totalCount: 0,
      serverNowIso: now.toISOString(),
    }
  }

  const { data: appointmentsData, error: apptError } = await supabase.rpc(
    'get_appointments'
  )

  if (apptError) {
    console.error('Patient appointments lookup failed:', {
      code: apptError.code,
    })
    throw new Error('Unable to load your appointments.')
  }

  // Strictly scope to the authenticated user's verified patient record
  const ownAppointments = (appointmentsData ?? []).filter(
    (appt) => appt.patient_id === patientRecord.id
  )

  const upcoming: AppointmentSummary[] = []
  const previous: AppointmentSummary[] = []

  for (const appt of ownAppointments) {
    const isActiveStatus =
      appt.status === 'SCHEDULED' ||
      appt.status === 'CONFIRMED' ||
      appt.status === 'IN_PROGRESS'
    const isFutureOrInProgress =
      appt.status === 'IN_PROGRESS' || Date.parse(appt.scheduled_at) >= nowMs

    if (isActiveStatus && isFutureOrInProgress) {
      upcoming.push(appt)
    } else {
      previous.push(appt)
    }
  }

  upcoming.sort(
    (a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at)
  )
  previous.sort(
    (a, b) => Date.parse(b.scheduled_at) - Date.parse(a.scheduled_at)
  )

  return {
    linkedPatient: patientRecord,
    upcoming,
    previous,
    totalCount: ownAppointments.length,
    serverNowIso: now.toISOString(),
  }
}

// ─── Dashboard Today Appointment Statistics (Asia/Kolkata) ────────────────────

export async function getTodayAppointmentStats(doctorId?: string) {
  const supabase = await createClient()
  const todayIST = getISTTodayDateString()
  const { start, end } = getISTDayRange(todayIST)

  let activeQuery = supabase
    .from('appointments')
    .select('*', { count: 'exact', head: true })
    .gte('scheduled_at', start)
    .lte('scheduled_at', end)
    .not('status', 'in', '(CANCELLED,NO_SHOW)')

  let totalQuery = supabase
    .from('appointments')
    .select('*', { count: 'exact', head: true })
    .gte('scheduled_at', start)
    .lte('scheduled_at', end)

  if (doctorId) {
    activeQuery = activeQuery.eq('doctor_id', doctorId)
    totalQuery = totalQuery.eq('doctor_id', doctorId)
  }

  const [activeRes, totalRes] = await Promise.all([activeQuery, totalQuery])

  return {
    todayIST,
    activeCount: activeRes.count ?? 0,
    totalCount: totalRes.count ?? 0,
    error: activeRes.error || totalRes.error,
  }
}

// ─── Patient Self-Service Booking Form Data ───────────────────────────────────

export type PatientBookingFormData = {
  linkedPatient: LinkedPatientSummary | null
  canSubmitRequest: boolean
  isStaffPreview: boolean
  doctors: BookingDoctorOption[]
  departments: BookingDepartmentOption[]
  bookedSlots: BookedSlotRecord[]
  ownPendingRequestSlots: string[]
  pendingRequestCount: number
  todayIST: string
  serverNowIso: string
}

export async function getPatientBookingFormData(): Promise<PatientBookingFormData> {
  const user = await getCurrentUser()

  if (
    !user ||
    (user.profile.role !== 'PATIENT' && user.profile.role !== 'ADMIN')
  ) {
    throw new Error('Patient appointment booking access denied.')
  }

  const supabase = await createClient()
  const now = new Date()
  const todayIST = getISTTodayDateString(now)
  const serverNowIso = now.toISOString()

  const { data: patientRecord, error: patientError } = await supabase
    .from('patients')
    .select('id, mrn, full_name')
    .eq('user_id', user.id)
    .maybeSingle()

  if (patientError) {
    console.error('Patient booking profile lookup failed:', {
      code: patientError.code,
    })
    throw new Error('Unable to verify your linked patient record.')
  }

  const isPatientRole = user.profile.role === 'PATIENT'

  if (!patientRecord || !isPatientRole) {
    return {
      linkedPatient: patientRecord ?? null,
      canSubmitRequest: false,
      isStaffPreview: user.profile.role === 'ADMIN',
      doctors: [],
      departments: [],
      bookedSlots: [],
      ownPendingRequestSlots: [],
      pendingRequestCount: 0,
      todayIST,
      serverNowIso,
    }
  }

  const [doctorsRes, schedulesRes, slotsRes, pendingReqRes] = await Promise.all([
    supabase.rpc('get_patient_booking_doctors'),
    supabase
      .from('doctor_schedules')
      .select(
        'id, doctor_id, department_id, day_of_week, start_time, end_time, slot_duration_minutes, max_appointments'
      )
      .eq('is_active', true)
      .eq('slot_duration_minutes', APPOINTMENT_SLOT_MINUTES)
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true }),
    supabase.rpc('get_doctor_booked_slots', { p_from_date: todayIST }),
    supabase.rpc('get_appointment_requests', { p_status: 'PENDING' }),
  ])

  if (doctorsRes.error) {
    console.error('Patient booking doctors lookup failed:', {
      code: doctorsRes.error.code,
    })
    throw new Error(
      'Unable to load available doctors. Ensure migration 029 is applied.'
    )
  }

  if (schedulesRes.error) {
    console.error('Patient booking schedules lookup failed:', {
      code: schedulesRes.error.code,
    })
    throw new Error('Unable to load doctor schedules.')
  }

  if (slotsRes.error) {
    console.error('Patient booking slots lookup failed:', {
      code: slotsRes.error.code,
    })
    throw new Error('Unable to load doctor slot availability.')
  }

  const scheduleRows: DoctorScheduleWindow[] = schedulesRes.data ?? []
  const departmentMap = new Map<string, string>()

  const doctors: BookingDoctorOption[] = (doctorsRes.data ?? [])
    .map((doc) => {
      departmentMap.set(doc.department_id, doc.department_name)
      const docSchedules = scheduleRows.filter(
        (s) =>
          s.doctor_id === doc.doctor_id &&
          s.department_id === doc.department_id
      )

      return {
        doctor_id: doc.doctor_id,
        doctor_name: doc.doctor_name,
        department_id: doc.department_id,
        department_name: doc.department_name,
        specialization: doc.specialization ?? null,
        schedules: docSchedules,
      }
    })
    .filter((doc) => doc.schedules.length > 0)

  const departments: BookingDepartmentOption[] = Array.from(
    departmentMap.entries()
  )
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

  // Privacy-preserving booked slots: never includes other patients' IDs
  const bookedSlots: BookedSlotRecord[] = (slotsRes.data ?? []).map((slot) => ({
    doctor_id: slot.doctor_id,
    patient_id: slot.is_own_appointment ? patientRecord.id : '',
    scheduled_at: slot.scheduled_at,
    duration_minutes: Number(slot.duration_minutes ?? APPOINTMENT_SLOT_MINUTES),
  }))

  const ownPending = (pendingReqRes.data ?? []).filter(
    (req) => req.patient_id === patientRecord.id && req.status === 'PENDING'
  )

  return {
    linkedPatient: patientRecord,
    canSubmitRequest: true,
    isStaffPreview: false,
    doctors,
    departments,
    bookedSlots,
    ownPendingRequestSlots: ownPending.map((req) => req.requested_at),
    pendingRequestCount: ownPending.length,
    todayIST,
    serverNowIso,
  }
}

// ─── Patient Portal Appointment Requests ──────────────────────────────────────

export type PatientPortalAppointmentRequestsData = {
  linkedPatient: LinkedPatientSummary | null
  pending: AppointmentRequestSummary[]
  rejected: AppointmentRequestSummary[]
  approved: AppointmentRequestSummary[]
  allRequests: AppointmentRequestSummary[]
}

export async function getPatientPortalAppointmentRequests(): Promise<PatientPortalAppointmentRequestsData> {
  const user = await getCurrentUser()

  if (
    !user ||
    (user.profile.role !== 'PATIENT' && user.profile.role !== 'ADMIN')
  ) {
    throw new Error('Appointment requests access denied.')
  }

  const supabase = await createClient()

  const { data: patientRecord, error: patientError } = await supabase
    .from('patients')
    .select('id, mrn, full_name')
    .eq('user_id', user.id)
    .maybeSingle()

  if (patientError || !patientRecord) {
    return {
      linkedPatient: null,
      pending: [],
      rejected: [],
      approved: [],
      allRequests: [],
    }
  }

  const { data, error } = await supabase.rpc('get_appointment_requests', {
    p_status: null,
  })

  if (error) {
    console.error('Patient appointment requests lookup failed:', {
      code: error.code,
    })
    throw new Error('Unable to load your appointment requests.')
  }

  // Strictly scope to the authenticated user's verified patient record
  const ownRequests: AppointmentRequestSummary[] = (data ?? [])
    .filter((req) => req.patient_id === patientRecord.id)
    .map((req) => ({
      ...req,
      duration_minutes: Number(req.duration_minutes ?? APPOINTMENT_SLOT_MINUTES),
    }))

  return {
    linkedPatient: patientRecord,
    pending: ownRequests.filter((r) => r.status === 'PENDING'),
    rejected: ownRequests.filter((r) => r.status === 'REJECTED'),
    approved: ownRequests.filter((r) => r.status === 'APPROVED'),
    allRequests: ownRequests,
  }
}

// ─── Receptionist / Admin Appointment Requests Queue ──────────────────────────

export type ReceptionistAppointmentRequestSummary = AppointmentRequestSummary & {
  patient_phone: string | null
}

export async function getReceptionistAppointmentRequests(statusFilter?: string) {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canManageAppointments.includes(user.profile.role)) {
    throw new Error('Appointment request verification access denied.')
  }

  const safeStatus =
    statusFilter &&
    APPOINTMENT_REQUEST_STATUSES.includes(
      statusFilter as AppointmentRequestStatus
    )
      ? (statusFilter as AppointmentRequestStatus)
      : null

  const supabase = await createClient()
  const [listRes, countRes] = await Promise.all([
    supabase.rpc('get_appointment_requests', { p_status: safeStatus }),
    supabase.rpc('get_pending_appointment_requests_count'),
  ])

  if (listRes.error) {
    console.error('Receptionist appointment requests lookup failed:', {
      code: listRes.error.code,
    })
    throw new Error('Unable to load appointment requests.')
  }

  const rawRequests = listRes.data ?? []
  const uniquePatientIds = Array.from(
    new Set(rawRequests.map((req) => req.patient_id))
  )

  // Authorized staff-only phone lookup backed by "patients: administrative read" RLS
  // (ADMIN and RECEPTIONIST only; never exposed to patient accounts).
  const phoneByPatientId = new Map<string, string | null>()

  if (uniquePatientIds.length > 0) {
    const { data: patientRows, error: phoneError } = await supabase
      .from('patients')
      .select('id, phone')
      .in('id', uniquePatientIds)

    if (phoneError) {
      console.error('Patient phone lookup for appointment requests failed:', {
        code: phoneError.code,
      })
    } else {
      for (const pt of patientRows ?? []) {
        phoneByPatientId.set(pt.id, pt.phone?.trim() || null)
      }
    }
  }

  const requests: ReceptionistAppointmentRequestSummary[] = rawRequests.map(
    (req) => ({
      ...req,
      duration_minutes: Number(req.duration_minutes ?? APPOINTMENT_SLOT_MINUTES),
      patient_phone: phoneByPatientId.get(req.patient_id) ?? null,
    })
  )

  return {
    requests,
    pendingCount: Number(
      countRes.data ?? requests.filter((r) => r.status === 'PENDING').length
    ),
    statusFilter: safeStatus,
  }
}

// ─── Exact Uncapped Pending Appointment Requests Count ────────────────────────

export async function getPendingAppointmentRequestsCount(): Promise<{
  count: number
  error: boolean
}> {
  const user = await getCurrentUser()
  if (
    !user ||
    !['ADMIN', 'RECEPTIONIST', 'PATIENT'].includes(user.profile.role)
  ) {
    return { count: 0, error: false }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc(
    'get_pending_appointment_requests_count'
  )

  if (error) {
    console.error('Pending appointment requests count failed:', {
      code: error.code,
    })
    return { count: 0, error: true }
  }

  return { count: Number(data ?? 0), error: false }
}
