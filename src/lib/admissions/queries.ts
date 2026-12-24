import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type {
  AdmissionDoctor,
  AdmissionStatus,
  AdmissionSummary,
} from '@/types/database'
import { ADMISSION_STATUSES } from './utils'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ─── View Types ───────────────────────────────────────────────────────────────

export type AdmissionFilters = {
  search?: string
  status?: string
  wardId?: string
  doctorId?: string
}

export type AdmissionPatientOption = {
  id: string
  mrn: string
  full_name: string
  phone: string
  is_currently_admitted: boolean
}

export type AvailableBedOption = {
  id: string
  ward_id: string
  bed_number: string
  bed_type: string | null
}

export type ActiveWardOption = {
  id: string
  name: string
  ward_type: string
  floor: string | null
  department_id: string
  department_name: string
  available_beds: AvailableBedOption[]
}

export type AdmissionFormData = {
  patients: AdmissionPatientOption[]
  doctors: AdmissionDoctor[]
  wards: ActiveWardOption[]
  totalAvailableBeds: number
}

export type TransferTargetData = {
  wards: ActiveWardOption[]
  totalAvailableBeds: number
}

export type PatientPortalAdmissionsData = {
  linkedPatient: {
    id: string
    mrn: string
    full_name: string
  } | null
  activeAdmission: AdmissionSummary | null
  history: AdmissionSummary[]
  totalCount: number
  serverNowIso: string
}

export type AdmissionCounts = {
  activeCount: number
  dischargedCount: number
  transferredCount: number
  totalCount: number
}

// ─── Role-Scoped Exact Admission Counts (Uncapped by 200-Row Limit) ───────────

export async function getAdmissionStats(): Promise<AdmissionCounts> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewAdmissions.includes(user.profile.role)) {
    throw new Error('Admission statistics access denied.')
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_admission_stats')

  if (error) {
    console.error('Admission stats lookup failed:', { code: error.code })
    throw new Error('Unable to load admission statistics.')
  }

  const row = data?.[0]
  return {
    activeCount: Number(row?.active_count ?? 0),
    dischargedCount: Number(row?.discharged_count ?? 0),
    transferredCount: Number(row?.transferred_count ?? 0),
    totalCount: Number(row?.total_count ?? 0),
  }
}

// ─── Role-Scoped Admissions Listing (via get_admissions RPC) ──────────────────

export async function getAdmissions(filters: AdmissionFilters = {}) {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewAdmissions.includes(user.profile.role)) {
    throw new Error('Admission directory access denied.')
  }

  const supabase = await createClient()
  const [listRes, statsRes] = await Promise.all([
    supabase.rpc('get_admissions'),
    supabase.rpc('get_admission_stats'),
  ])

  if (listRes.error) {
    console.error('Admissions lookup failed:', { code: listRes.error.code })
    throw new Error('Unable to load admissions.')
  }

  if (statsRes.error) {
    console.error('Admission stats lookup failed:', {
      code: statsRes.error.code,
    })
  }

  const allAdmissions: AdmissionSummary[] = listRes.data ?? []
  const statsRow = statsRes.data?.[0]

  const stats: AdmissionCounts = statsRow
    ? {
        activeCount: Number(statsRow.active_count ?? 0),
        dischargedCount: Number(statsRow.discharged_count ?? 0),
        transferredCount: Number(statsRow.transferred_count ?? 0),
        totalCount: Number(statsRow.total_count ?? 0),
      }
    : {
        activeCount: allAdmissions.filter((a) => a.status === 'ADMITTED').length,
        dischargedCount: allAdmissions.filter((a) => a.status === 'DISCHARGED')
          .length,
        transferredCount: allAdmissions.filter(
          (a) => a.status === 'TRANSFERRED'
        ).length,
        totalCount: allAdmissions.length,
      }

  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()
  const safeStatus =
    filters.status &&
    ADMISSION_STATUSES.includes(filters.status as AdmissionStatus)
      ? (filters.status as AdmissionStatus)
      : ''
  const safeWardId =
    filters.wardId && UUID_PATTERN.test(filters.wardId.trim())
      ? filters.wardId.trim()
      : ''
  const safeDoctorId =
    filters.doctorId && UUID_PATTERN.test(filters.doctorId.trim())
      ? filters.doctorId.trim()
      : ''

  const filtered = allAdmissions.filter((adm) => {
    if (safeStatus && adm.status !== safeStatus) return false
    if (safeWardId && adm.ward_id !== safeWardId) return false
    if (safeDoctorId && adm.doctor_id !== safeDoctorId) return false

    if (safeSearch) {
      const matches =
        adm.patient_name.toLowerCase().includes(safeSearch) ||
        adm.patient_mrn.toLowerCase().includes(safeSearch) ||
        adm.doctor_name.toLowerCase().includes(safeSearch) ||
        adm.ward_name.toLowerCase().includes(safeSearch) ||
        adm.bed_number.toLowerCase().includes(safeSearch) ||
        adm.department_name.toLowerCase().includes(safeSearch) ||
        adm.admission_reason.toLowerCase().includes(safeSearch)
      if (!matches) return false
    }

    return true
  })

  const activeAdmissions = filtered.filter((a) => a.status === 'ADMITTED')
  const historyAdmissions = filtered.filter((a) => a.status !== 'ADMITTED')

  return {
    admissions: filtered,
    activeAdmissions,
    historyAdmissions,
    allAdmissions,
    stats,
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      status: safeStatus,
      wardId: safeWardId,
      doctorId: safeDoctorId,
    },
    serverNowIso: new Date().toISOString(),
  }
}

// ─── Retrieve Single Admission Details ────────────────────────────────────────

export async function getAdmissionById(
  admissionId: string
): Promise<AdmissionSummary | null> {
  if (!UUID_PATTERN.test(admissionId)) {
    return null
  }

  const { allAdmissions } = await getAdmissions()
  return allAdmissions.find((a) => a.admission_id === admissionId) ?? null
}

// ─── Helper: Active Wards with Strictly AVAILABLE Beds ────────────────────────

async function loadActiveWardsWithAvailableBeds(): Promise<TransferTargetData> {
  const supabase = await createClient()

  const [wardsRes, deptsRes, bedsRes, activeAdmRes] = await Promise.all([
    supabase
      .from('wards')
      .select('id, name, ward_type, floor, department_id, is_active')
      .eq('is_active', true)
      .order('name', { ascending: true }),
    supabase.from('departments').select('id, name'),
    supabase
      .from('beds')
      .select('id, ward_id, bed_number, bed_type, status')
      .eq('status', 'AVAILABLE')
      .order('bed_number', { ascending: true }),
    supabase.from('admissions').select('bed_id').eq('status', 'ADMITTED'),
  ])

  if (wardsRes.error) {
    console.error('Active wards lookup failed:', { code: wardsRes.error.code })
    throw new Error('Unable to load active wards.')
  }

  if (deptsRes.error) {
    console.error('Departments lookup failed:', { code: deptsRes.error.code })
    throw new Error('Unable to load departments.')
  }

  if (bedsRes.error) {
    console.error('Available beds lookup failed:', { code: bedsRes.error.code })
    throw new Error('Unable to load available beds.')
  }

  const deptMap = new Map((deptsRes.data ?? []).map((d) => [d.id, d.name]))
  const occupiedBedIds = new Set(
    (activeAdmRes.data ?? []).map((row) => row.bed_id)
  )

  const bedsByWard = new Map<string, AvailableBedOption[]>()
  let totalAvailableBeds = 0

  for (const bed of bedsRes.data ?? []) {
    if (occupiedBedIds.has(bed.id)) continue
    const list = bedsByWard.get(bed.ward_id) ?? []
    list.push({
      id: bed.id,
      ward_id: bed.ward_id,
      bed_number: bed.bed_number,
      bed_type: bed.bed_type,
    })
    bedsByWard.set(bed.ward_id, list)
  }

  const wards: ActiveWardOption[] = (wardsRes.data ?? []).map((w) => {
    const avail = bedsByWard.get(w.id) ?? []
    totalAvailableBeds += avail.length
    return {
      id: w.id,
      name: w.name,
      ward_type: w.ward_type,
      floor: w.floor,
      department_id: w.department_id,
      department_name: deptMap.get(w.department_id) ?? 'Unassigned',
      available_beds: avail,
    }
  })

  return {
    wards,
    totalAvailableBeds,
  }
}

// ─── Transfer Target Wards & Available Beds ───────────────────────────────────

export async function getTransferTargets(): Promise<TransferTargetData> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canTransferPatients.includes(user.profile.role)) {
    throw new Error('Transfer target access denied.')
  }

  return loadActiveWardsWithAvailableBeds()
}

// ─── Admission Form Data (Patients, Eligible Doctors, Active Wards/Beds) ──────

export async function getAdmissionFormData(
  preselectedPatientId?: string
): Promise<AdmissionFormData> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canCreateAdmissions.includes(user.profile.role)) {
    throw new Error('Patient admission access denied.')
  }

  const supabase = await createClient()

  const [patientsRes, doctorsRes, activePatientAdmRes, wardData] =
    await Promise.all([
      supabase
        .from('patients')
        .select('id, mrn, full_name, phone')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.rpc('get_admission_doctors'),
      supabase.from('admissions').select('patient_id').eq('status', 'ADMITTED'),
      loadActiveWardsWithAvailableBeds(),
    ])

  if (patientsRes.error) {
    console.error('Patients lookup for admission failed:', {
      code: patientsRes.error.code,
    })
    throw new Error('Unable to load registered patients.')
  }

  if (doctorsRes.error) {
    console.error('Admission doctors lookup failed:', {
      code: doctorsRes.error.code,
    })
    throw new Error('Unable to load eligible doctors.')
  }

  const rawPatients = patientsRes.data ?? []

  if (
    preselectedPatientId &&
    UUID_PATTERN.test(preselectedPatientId) &&
    !rawPatients.some((p) => p.id === preselectedPatientId)
  ) {
    const { data: singlePatient } = await supabase
      .from('patients')
      .select('id, mrn, full_name, phone')
      .eq('id', preselectedPatientId)
      .maybeSingle()

    if (singlePatient) {
      rawPatients.unshift(singlePatient)
    }
  }

  const admittedPatientIds = new Set(
    (activePatientAdmRes.data ?? []).map((row) => row.patient_id)
  )

  const patients: AdmissionPatientOption[] = rawPatients.map((p) => ({
    ...p,
    is_currently_admitted: admittedPatientIds.has(p.id),
  }))

  return {
    patients,
    doctors: doctorsRes.data ?? [],
    wards: wardData.wards,
    totalAvailableBeds: wardData.totalAvailableBeds,
  }
}

// ─── Patient Portal Own Admissions ────────────────────────────────────────────

export async function getPatientPortalAdmissions(): Promise<PatientPortalAdmissionsData> {
  const user = await getCurrentUser()

  if (
    !user ||
    (user.profile.role !== 'PATIENT' && user.profile.role !== 'ADMIN')
  ) {
    throw new Error('Patient admission access denied.')
  }

  const supabase = await createClient()
  const nowIso = new Date().toISOString()

  const { data: patientRecord, error: patientError } = await supabase
    .from('patients')
    .select('id, mrn, full_name')
    .eq('user_id', user.id)
    .maybeSingle()

  if (patientError) {
    console.error('Patient record lookup failed:', { code: patientError.code })
    throw new Error('Unable to verify your patient record.')
  }

  if (!patientRecord) {
    return {
      linkedPatient: null,
      activeAdmission: null,
      history: [],
      totalCount: 0,
      serverNowIso: nowIso,
    }
  }

  const [admRes, statsRes] = await Promise.all([
    supabase.rpc('get_admissions'),
    supabase.rpc('get_admission_stats'),
  ])

  if (admRes.error) {
    console.error('Patient admissions lookup failed:', {
      code: admRes.error.code,
    })
    throw new Error('Unable to load your admission records.')
  }

  // Strictly scope to the authenticated user's verified patient record
  const ownAdmissions = (admRes.data ?? []).filter(
    (a) => a.patient_id === patientRecord.id
  )

  const activeAdmission =
    ownAdmissions.find((a) => a.status === 'ADMITTED') ?? null
  const history = ownAdmissions.filter((a) => a.status !== 'ADMITTED')
  const exactTotal =
    user.profile.role === 'PATIENT' && statsRes.data?.[0]
      ? Number(statsRes.data[0].total_count ?? ownAdmissions.length)
      : ownAdmissions.length

  return {
    linkedPatient: patientRecord,
    activeAdmission,
    history,
    totalCount: exactTotal,
    serverNowIso: nowIso,
  }
}
