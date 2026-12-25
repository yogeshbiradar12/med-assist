import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type {
  NurseAssignedPatient,
  NursingNoteSummary,
  PatientVitalSummary,
} from '@/types/database'
import { PG_UUID_PATTERN } from './validations'

// ─── View Types ───────────────────────────────────────────────────────────────

export type NurseDashboardStatsSummary = {
  assignedDepartmentId: string | null
  assignedDepartmentName: string | null
  activeInpatients: number
  openIpdEncounters: number
  vitalsToday: number
  notesToday: number
  patientsWithVitalsToday: number
  isAdminScope: boolean
}

export type NursePatientFilters = {
  search?: string
  wardId?: string
  encounterState?: string // 'all' | 'open' | 'awaiting_encounter'
}

export type NursingHistoryFilters = {
  encounterId?: string
  patientId?: string
  search?: string
}

// ─── Numeric Coercion Helper (PostgREST numeric -> number) ────────────────────

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function normalizeAssignedPatient(
  row: NurseAssignedPatient
): NurseAssignedPatient {
  return {
    ...row,
    latest_temperature_celsius: toNullableNumber(row.latest_temperature_celsius),
    latest_bp_systolic: toNullableNumber(row.latest_bp_systolic),
    latest_bp_diastolic: toNullableNumber(row.latest_bp_diastolic),
    latest_heart_rate_bpm: toNullableNumber(row.latest_heart_rate_bpm),
    latest_respiratory_rate: toNullableNumber(row.latest_respiratory_rate),
    latest_oxygen_saturation: toNullableNumber(row.latest_oxygen_saturation),
    latest_weight_kg: toNullableNumber(row.latest_weight_kg),
    latest_height_cm: toNullableNumber(row.latest_height_cm),
    total_vitals_count: Number(row.total_vitals_count ?? 0),
    total_notes_count: Number(row.total_notes_count ?? 0),
  }
}

function normalizeVitalSummary(row: PatientVitalSummary): PatientVitalSummary {
  return {
    ...row,
    temperature_celsius: toNullableNumber(row.temperature_celsius),
    blood_pressure_systolic: toNullableNumber(row.blood_pressure_systolic),
    blood_pressure_diastolic: toNullableNumber(row.blood_pressure_diastolic),
    heart_rate_bpm: toNullableNumber(row.heart_rate_bpm),
    respiratory_rate: toNullableNumber(row.respiratory_rate),
    oxygen_saturation: toNullableNumber(row.oxygen_saturation),
    weight_kg: toNullableNumber(row.weight_kg),
    height_cm: toNullableNumber(row.height_cm),
  }
}

// ─── Exact Role-Scoped Nursing Dashboard Statistics (Uncapped) ────────────────

export async function getNursingDashboardStats(): Promise<NurseDashboardStatsSummary> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canWriteNursingNotes.includes(user.profile.role)) {
    throw new Error('Nursing dashboard statistics access denied.')
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_nursing_dashboard_stats')

  if (error) {
    console.error('Nursing dashboard stats failed:', { code: error.code })
    throw new Error('Unable to load nursing statistics.')
  }

  const row = data?.[0]
  return {
    assignedDepartmentId: row?.assigned_department_id ?? null,
    assignedDepartmentName: row?.assigned_department_name ?? null,
    activeInpatients: Number(row?.active_inpatients ?? 0),
    openIpdEncounters: Number(row?.open_ipd_encounters ?? 0),
    vitalsToday: Number(row?.vitals_today ?? 0),
    notesToday: Number(row?.notes_today ?? 0),
    patientsWithVitalsToday: Number(row?.patients_with_vitals_today ?? 0),
    isAdminScope: user.profile.role === 'ADMIN',
  }
}

// ─── Nurse Assigned Active Inpatients (With Encounters, Latest Vitals & Notes) ─

export async function getNurseAssignedPatients(
  filters: NursePatientFilters = {}
) {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canWriteNursingNotes.includes(user.profile.role)) {
    throw new Error('Assigned nursing patients access denied.')
  }

  const supabase = await createClient()
  const [patientsRes, statsRes] = await Promise.all([
    supabase.rpc('get_nurse_assigned_patients'),
    supabase.rpc('get_nursing_dashboard_stats'),
  ])

  if (patientsRes.error) {
    console.error('Nurse assigned patients lookup failed:', {
      code: patientsRes.error.code,
    })
    throw new Error('Unable to load assigned admitted patients.')
  }

  const allPatients = (patientsRes.data ?? []).map(normalizeAssignedPatient)

  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()
  const safeWardId =
    filters.wardId && PG_UUID_PATTERN.test(filters.wardId.trim())
      ? filters.wardId.trim()
      : ''
  const safeEncounterState =
    filters.encounterState === 'open' ||
    filters.encounterState === 'awaiting_encounter'
      ? filters.encounterState
      : 'all'

  const filtered = allPatients.filter((pt) => {
    if (safeWardId && pt.ward_id !== safeWardId) return false
    if (safeEncounterState === 'open' && !pt.open_encounter_id) return false
    if (safeEncounterState === 'awaiting_encounter' && pt.open_encounter_id) {
      return false
    }

    if (safeSearch) {
      const matches =
        pt.patient_name.toLowerCase().includes(safeSearch) ||
        pt.patient_mrn.toLowerCase().includes(safeSearch) ||
        pt.ward_name.toLowerCase().includes(safeSearch) ||
        pt.bed_number.toLowerCase().includes(safeSearch) ||
        pt.doctor_name.toLowerCase().includes(safeSearch)
      if (!matches) return false
    }

    return true
  })

  const wardMap = new Map<string, string>()
  for (const pt of allPatients) {
    wardMap.set(pt.ward_id, pt.ward_name)
  }
  const wardOptions = Array.from(wardMap.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const statsRow = statsRes.data?.[0]

  return {
    patients: filtered,
    allPatients,
    wardOptions,
    stats: {
      assignedDepartmentId: statsRow?.assigned_department_id ?? null,
      assignedDepartmentName: statsRow?.assigned_department_name ?? null,
      activeInpatients: Number(statsRow?.active_inpatients ?? allPatients.length),
      openIpdEncounters: Number(
        statsRow?.open_ipd_encounters ??
          allPatients.filter((p) => Boolean(p.open_encounter_id)).length
      ),
      vitalsToday: Number(statsRow?.vitals_today ?? 0),
      notesToday: Number(statsRow?.notes_today ?? 0),
      patientsWithVitalsToday: Number(statsRow?.patients_with_vitals_today ?? 0),
      isAdminScope: user.profile.role === 'ADMIN',
    } satisfies NurseDashboardStatsSummary,
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      wardId: safeWardId,
      encounterState: safeEncounterState,
    },
    serverNowIso: new Date().toISOString(),
  }
}

// ─── Authorized Vital Signs History ───────────────────────────────────────────

export async function getPatientVitals(
  filters: NursingHistoryFilters = {}
): Promise<PatientVitalSummary[]> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewEncounters.includes(user.profile.role)) {
    throw new Error('Patient vitals access denied.')
  }

  const safeEncounterId =
    filters.encounterId && PG_UUID_PATTERN.test(filters.encounterId.trim())
      ? filters.encounterId.trim()
      : null
  const safePatientId =
    filters.patientId && PG_UUID_PATTERN.test(filters.patientId.trim())
      ? filters.patientId.trim()
      : null
  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_patient_vitals', {
    p_encounter_id: safeEncounterId,
    p_patient_id: safePatientId,
  })

  if (error) {
    console.error('Patient vitals lookup failed:', { code: error.code })
    throw new Error('Unable to load patient vital signs.')
  }

  const normalized = (data ?? []).map(normalizeVitalSummary)

  if (!safeSearch) return normalized

  return normalized.filter(
    (v) =>
      v.patient_name.toLowerCase().includes(safeSearch) ||
      v.patient_mrn.toLowerCase().includes(safeSearch) ||
      v.recorded_by_name.toLowerCase().includes(safeSearch) ||
      (v.ward_name ?? '').toLowerCase().includes(safeSearch) ||
      (v.bed_number ?? '').toLowerCase().includes(safeSearch) ||
      (v.notes ?? '').toLowerCase().includes(safeSearch)
  )
}

// ─── Authorized Nursing Notes History ─────────────────────────────────────────

export async function getNursingNotes(
  filters: NursingHistoryFilters = {}
): Promise<NursingNoteSummary[]> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewNursingData.includes(user.profile.role)) {
    throw new Error('Nursing notes access denied.')
  }

  const safeEncounterId =
    filters.encounterId && PG_UUID_PATTERN.test(filters.encounterId.trim())
      ? filters.encounterId.trim()
      : null
  const safePatientId =
    filters.patientId && PG_UUID_PATTERN.test(filters.patientId.trim())
      ? filters.patientId.trim()
      : null
  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_nursing_notes', {
    p_encounter_id: safeEncounterId,
    p_patient_id: safePatientId,
  })

  if (error) {
    console.error('Nursing notes lookup failed:', { code: error.code })
    throw new Error('Unable to load nursing notes.')
  }

  const rows: NursingNoteSummary[] = data ?? []

  if (!safeSearch) return rows

  return rows.filter(
    (n) =>
      n.patient_name.toLowerCase().includes(safeSearch) ||
      n.patient_mrn.toLowerCase().includes(safeSearch) ||
      n.nurse_name.toLowerCase().includes(safeSearch) ||
      n.note.toLowerCase().includes(safeSearch) ||
      (n.ward_name ?? '').toLowerCase().includes(safeSearch) ||
      (n.bed_number ?? '').toLowerCase().includes(safeSearch)
  )
}

// ─── Doctor Encounter Nursing Context (Read-Only Vitals & Nursing Notes) ──────

export async function getEncounterNursingContext(
  encounterId: string,
  patientId: string
): Promise<{
  encounterVitals: PatientVitalSummary[]
  patientVitalsHistory: PatientVitalSummary[]
  encounterNotes: NursingNoteSummary[]
  patientNotesHistory: NursingNoteSummary[]
}> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewNursingData.includes(user.profile.role)) {
    return {
      encounterVitals: [],
      patientVitalsHistory: [],
      encounterNotes: [],
      patientNotesHistory: [],
    }
  }

  if (
    !PG_UUID_PATTERN.test(encounterId.trim()) ||
    !PG_UUID_PATTERN.test(patientId.trim())
  ) {
    return {
      encounterVitals: [],
      patientVitalsHistory: [],
      encounterNotes: [],
      patientNotesHistory: [],
    }
  }

  const [allPatientVitals, allPatientNotes] = await Promise.all([
    getPatientVitals({ patientId }),
    getNursingNotes({ patientId }),
  ])

  const encounterVitals = allPatientVitals.filter(
    (v) => v.encounter_id === encounterId
  )
  const encounterNotes = allPatientNotes.filter(
    (n) => n.encounter_id === encounterId
  )

  return {
    encounterVitals,
    patientVitalsHistory: allPatientVitals,
    encounterNotes,
    patientNotesHistory: allPatientNotes,
  }
}
