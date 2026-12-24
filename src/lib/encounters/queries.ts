import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type {
  ClinicalEncounterSummary,
  DoctorAssignedPatient,
  EncounterStatus,
  EncounterType,
} from '@/types/database'
import { ENCOUNTER_STATUSES, ENCOUNTER_TYPES } from './utils'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ─── View Types ───────────────────────────────────────────────────────────────

export type EncounterFilters = {
  search?: string
  type?: string
  status?: string
  patientId?: string
}

export type AssignedPatientFilters = {
  search?: string
  careType?: string // 'all' | 'ipd' | 'opd' | 'open_encounter'
}

export type DoctorDashboardConsultationCounts = {
  todayAppointments: number
  assignedPatients: number
  activeAdmissions: number
  openEncounters: number
  completedEncounters: number
  totalEncounters: number
}

// ─── Exact Role-Scoped Doctor Consultation Statistics (Uncapped) ──────────────

export async function getDoctorConsultationStats(): Promise<DoctorDashboardConsultationCounts> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canWriteClinical.includes(user.profile.role)) {
    throw new Error('Clinical statistics access denied.')
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_doctor_consultation_stats')

  if (error) {
    console.error('Doctor consultation stats failed:', { code: error.code })
    throw new Error('Unable to load clinical statistics.')
  }

  const row = data?.[0]
  return {
    todayAppointments: Number(row?.today_appointments ?? 0),
    assignedPatients: Number(row?.assigned_patients ?? 0),
    activeAdmissions: Number(row?.active_admissions ?? 0),
    openEncounters: Number(row?.open_encounters ?? 0),
    completedEncounters: Number(row?.completed_encounters ?? 0),
    totalEncounters: Number(row?.total_encounters ?? 0),
  }
}

// ─── Assigned Patients Directory (Doctor & Admin Only) ────────────────────────

export async function getDoctorAssignedPatients(
  filters: AssignedPatientFilters = {}
) {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canWriteClinical.includes(user.profile.role)) {
    throw new Error('Assigned patient directory access denied.')
  }

  const supabase = await createClient()
  const [patientsRes, statsRes] = await Promise.all([
    supabase.rpc('get_doctor_assigned_patients'),
    supabase.rpc('get_doctor_consultation_stats'),
  ])

  if (patientsRes.error) {
    console.error('Doctor assigned patients lookup failed:', {
      code: patientsRes.error.code,
    })
    throw new Error('Unable to load assigned patients.')
  }

  const allPatients: DoctorAssignedPatient[] = (patientsRes.data ?? []).map(
    (p) => ({
      ...p,
      total_appointments: Number(p.total_appointments ?? 0),
      total_encounters: Number(p.total_encounters ?? 0),
    })
  )

  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()
  const safeCareType =
    filters.careType === 'ipd' ||
    filters.careType === 'opd' ||
    filters.careType === 'open_encounter'
      ? filters.careType
      : 'all'

  const filtered = allPatients.filter((pt) => {
    if (safeCareType === 'ipd' && !pt.active_admission_id) return false
    if (safeCareType === 'opd' && !pt.latest_appointment_id) return false
    if (safeCareType === 'open_encounter' && !pt.open_encounter_id) return false

    if (safeSearch) {
      const matches =
        pt.patient_name.toLowerCase().includes(safeSearch) ||
        pt.patient_mrn.toLowerCase().includes(safeSearch) ||
        (pt.active_ward_name ?? '').toLowerCase().includes(safeSearch) ||
        (pt.active_bed_number ?? '').toLowerCase().includes(safeSearch)
      if (!matches) return false
    }

    return true
  })

  const statsRow = statsRes.data?.[0]

  return {
    patients: filtered,
    allPatients,
    totalAssignedCount: Number(
      statsRow?.assigned_patients ?? allPatients.length
    ),
    openEncountersCount: Number(statsRow?.open_encounters ?? 0),
    activeAdmissionsCount: Number(statsRow?.active_admissions ?? 0),
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      careType: safeCareType,
    },
    serverNowIso: new Date().toISOString(),
  }
}

// ─── Role-Scoped Encounter Directory ──────────────────────────────────────────

export async function getEncounters(filters: EncounterFilters = {}) {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewEncounters.includes(user.profile.role)) {
    throw new Error('Clinical encounters access denied.')
  }

  const supabase = await createClient()
  const isDoctorOrAdmin = PERMISSIONS.canWriteClinical.includes(
    user.profile.role
  )

  const [listRes, statsRes] = await Promise.all([
    supabase.rpc('get_encounters'),
    isDoctorOrAdmin
      ? supabase.rpc('get_doctor_consultation_stats')
      : Promise.resolve({ data: null, error: null }),
  ])

  if (listRes.error) {
    console.error('Encounters lookup failed:', { code: listRes.error.code })
    throw new Error('Unable to load clinical encounters.')
  }

  const allEncounters: ClinicalEncounterSummary[] = listRes.data ?? []

  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()
  const safeType =
    filters.type && ENCOUNTER_TYPES.includes(filters.type as EncounterType)
      ? (filters.type as EncounterType)
      : ''
  const safeStatus =
    filters.status &&
    ENCOUNTER_STATUSES.includes(filters.status as EncounterStatus)
      ? (filters.status as EncounterStatus)
      : ''
  const safePatientId =
    filters.patientId && UUID_PATTERN.test(filters.patientId.trim())
      ? filters.patientId.trim()
      : ''

  const filtered = allEncounters.filter((enc) => {
    if (safeType && enc.encounter_type !== safeType) return false
    if (safeStatus && enc.status !== safeStatus) return false
    if (safePatientId && enc.patient_id !== safePatientId) return false

    if (safeSearch) {
      const matches =
        enc.patient_name.toLowerCase().includes(safeSearch) ||
        enc.patient_mrn.toLowerCase().includes(safeSearch) ||
        enc.doctor_name.toLowerCase().includes(safeSearch) ||
        enc.department_name.toLowerCase().includes(safeSearch) ||
        (enc.chief_complaint ?? '').toLowerCase().includes(safeSearch) ||
        (enc.diagnosis ?? '').toLowerCase().includes(safeSearch) ||
        (enc.ward_name ?? '').toLowerCase().includes(safeSearch)
      if (!matches) return false
    }

    return true
  })

  const statsRow = statsRes.data?.[0]

  return {
    encounters: filtered,
    allEncounters,
    counts: {
      open: Number(
        statsRow?.open_encounters ??
          allEncounters.filter((e) => e.status === 'OPEN').length
      ),
      completed: Number(
        statsRow?.completed_encounters ??
          allEncounters.filter((e) => e.status === 'COMPLETED').length
      ),
      total: Number(statsRow?.total_encounters ?? allEncounters.length),
    },
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      type: safeType,
      status: safeStatus,
      patientId: safePatientId,
    },
  }
}

// ─── Single Encounter Detail + Patient Consultation History ───────────────────

export async function getEncounterById(
  encounterId: string
): Promise<ClinicalEncounterSummary | null> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewEncounters.includes(user.profile.role)) {
    throw new Error('Clinical encounter access denied.')
  }

  if (!UUID_PATTERN.test(encounterId)) {
    return null
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_encounter_by_id', {
    p_encounter_id: encounterId,
  })

  if (error) {
    console.error('Encounter detail lookup failed:', { code: error.code })
    throw new Error('Unable to load clinical encounter details.')
  }

  return data?.[0] ?? null
}

export async function getPatientConsultationHistory(
  patientId: string,
  excludeEncounterId?: string
): Promise<ClinicalEncounterSummary[]> {
  if (!UUID_PATTERN.test(patientId)) {
    return []
  }

  const { allEncounters } = await getEncounters({ patientId })
  return allEncounters.filter(
    (e) =>
      e.patient_id === patientId &&
      (!excludeEncounterId || e.encounter_id !== excludeEncounterId)
  )
}
