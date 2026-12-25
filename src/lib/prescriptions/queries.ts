import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type {
  CatalogMedicineOption,
  ClinicalEncounterSummary,
  PrescriptionItemDetail,
  PrescriptionStatus,
  PrescriptionSummary,
} from '@/types/database'
import { PG_UUID_PATTERN } from './validations'
import { PRESCRIPTION_STATUSES } from './utils'

// ─── View Types ───────────────────────────────────────────────────────────────

export type DoctorPrescriptionStatsSummary = {
  totalPrescriptions: number
  pendingPrescriptions: number
  dispensedPrescriptions: number
  cancelledPrescriptions: number
  prescriptionsToday: number
  openEncountersAvailable: number
}

export type PrescriptionFilters = {
  search?: string
  status?: string
  encounterId?: string
  patientId?: string
}

// ─── Normalizers ──────────────────────────────────────────────────────────────

function normalizePrescriptionSummary(
  row: PrescriptionSummary
): PrescriptionSummary {
  return {
    ...row,
    item_count: Number(row.item_count ?? 0),
    total_quantity: Number(row.total_quantity ?? 0),
  }
}

function normalizePrescriptionItem(
  row: PrescriptionItemDetail
): PrescriptionItemDetail {
  return {
    ...row,
    duration_days: Number(row.duration_days),
    quantity: Number(row.quantity),
  }
}

// ─── Doctor Prescription Statistics (Uncapped) ────────────────────────────────

export async function getDoctorPrescriptionStats(): Promise<DoctorPrescriptionStatsSummary> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canWriteClinical.includes(user.profile.role)) {
    throw new Error('Prescription statistics access denied.')
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_doctor_prescription_stats')

  if (error) {
    console.error('Doctor prescription stats failed:', { code: error.code })
    throw new Error('Unable to load prescription statistics.')
  }

  const row = data?.[0]
  return {
    totalPrescriptions: Number(row?.total_prescriptions ?? 0),
    pendingPrescriptions: Number(row?.pending_prescriptions ?? 0),
    dispensedPrescriptions: Number(row?.dispensed_prescriptions ?? 0),
    cancelledPrescriptions: Number(row?.cancelled_prescriptions ?? 0),
    prescriptionsToday: Number(row?.prescriptions_today ?? 0),
    openEncountersAvailable: Number(row?.open_encounters_available ?? 0),
  }
}

// ─── Authorized Prescriptions Directory ───────────────────────────────────────

export async function getPrescriptions(filters: PrescriptionFilters = {}) {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewPrescriptions.includes(user.profile.role)) {
    throw new Error('Prescriptions access denied.')
  }

  const safeStatus =
    filters.status &&
    PRESCRIPTION_STATUSES.includes(filters.status as PrescriptionStatus)
      ? (filters.status as PrescriptionStatus)
      : null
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
  const isClinical = PERMISSIONS.canWriteClinical.includes(user.profile.role)

  const [listRes, statsRes] = await Promise.all([
    supabase.rpc('get_prescriptions', {
      p_encounter_id: safeEncounterId,
      p_patient_id: safePatientId,
      p_status: safeStatus,
    }),
    isClinical
      ? supabase.rpc('get_doctor_prescription_stats')
      : Promise.resolve({ data: null, error: null }),
  ])

  if (listRes.error) {
    console.error('Prescriptions lookup failed:', { code: listRes.error.code })
    throw new Error('Unable to load prescriptions.')
  }

  const allPrescriptions = (listRes.data ?? []).map(
    normalizePrescriptionSummary
  )

  const filtered = safeSearch
    ? allPrescriptions.filter(
        (rx) =>
          rx.patient_name.toLowerCase().includes(safeSearch) ||
          rx.patient_mrn.toLowerCase().includes(safeSearch) ||
          rx.doctor_name.toLowerCase().includes(safeSearch) ||
          rx.department_name.toLowerCase().includes(safeSearch) ||
          rx.prescription_id.toLowerCase().includes(safeSearch) ||
          (rx.notes ?? '').toLowerCase().includes(safeSearch)
      )
    : allPrescriptions

  const statsRow = statsRes.data?.[0]

  return {
    prescriptions: filtered,
    stats: {
      totalPrescriptions: Number(
        statsRow?.total_prescriptions ?? allPrescriptions.length
      ),
      pendingPrescriptions: Number(
        statsRow?.pending_prescriptions ??
          allPrescriptions.filter((r) => r.status === 'PENDING').length
      ),
      dispensedPrescriptions: Number(
        statsRow?.dispensed_prescriptions ??
          allPrescriptions.filter((r) => r.status === 'DISPENSED').length
      ),
      cancelledPrescriptions: Number(
        statsRow?.cancelled_prescriptions ??
          allPrescriptions.filter((r) => r.status === 'CANCELLED').length
      ),
      prescriptionsToday: Number(statsRow?.prescriptions_today ?? 0),
      openEncountersAvailable: Number(statsRow?.open_encounters_available ?? 0),
    } satisfies DoctorPrescriptionStatsSummary,
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      status: safeStatus ?? '',
    },
    canIssue: PERMISSIONS.canIssuePrescriptions.includes(user.profile.role),
  }
}

// ─── Single Prescription With Items (Uncapped Detail) ─────────────────────────

export async function getPrescriptionDetail(prescriptionId: string): Promise<{
  prescription: PrescriptionSummary
  items: PrescriptionItemDetail[]
} | null> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewPrescriptions.includes(user.profile.role)) {
    throw new Error('Prescription detail access denied.')
  }

  const cleanId = prescriptionId.trim()
  if (!PG_UUID_PATTERN.test(cleanId)) {
    return null
  }

  const supabase = await createClient()
  const [rxRes, itemsRes] = await Promise.all([
    supabase.rpc('get_prescription_by_id', { p_prescription_id: cleanId }),
    supabase.rpc('get_prescription_items', { p_prescription_id: cleanId }),
  ])

  if (rxRes.error) {
    console.error('Prescription detail lookup failed:', {
      code: rxRes.error.code,
    })
    throw new Error('Unable to load prescription details.')
  }

  const rxRow = rxRes.data?.[0]
  if (!rxRow) {
    return null
  }

  if (itemsRes.error) {
    console.error('Prescription items lookup failed:', {
      code: itemsRes.error.code,
    })
    throw new Error('Unable to load prescription items.')
  }

  return {
    prescription: normalizePrescriptionSummary(rxRow),
    items: (itemsRes.data ?? []).map(normalizePrescriptionItem),
  }
}

// ─── Encounter-Linked Prescriptions (Doctor Encounter Page) ───────────────────

export async function getEncounterPrescriptions(
  encounterId: string
): Promise<PrescriptionSummary[]> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewPrescriptions.includes(user.profile.role)) {
    return []
  }

  const cleanId = encounterId.trim()
  if (!PG_UUID_PATTERN.test(cleanId)) {
    return []
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_prescriptions', {
    p_encounter_id: cleanId,
    p_patient_id: null,
    p_status: null,
  })

  if (error) {
    console.error('Encounter prescriptions lookup failed:', {
      code: error.code,
    })
    return []
  }

  return (data ?? []).map(normalizePrescriptionSummary)
}

// ─── Eligible Open Encounters for Doctor Prescription Creation ────────────────

export async function getEligiblePrescriptionEncounters(): Promise<
  ClinicalEncounterSummary[]
> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canIssuePrescriptions.includes(user.profile.role)) {
    return []
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_encounters')

  if (error) {
    console.error('Eligible encounters lookup failed:', { code: error.code })
    throw new Error('Unable to load eligible clinical encounters.')
  }

  return (data ?? []).filter(
    (enc) =>
      enc.doctor_id === user.id &&
      enc.status === 'OPEN' &&
      (!enc.admission_id || enc.admission_status === 'ADMITTED')
  )
}

// ─── Active Pharmacy Catalog Medicines (Read-Only From Tauz's Catalog) ────────

export async function getActiveCatalogMedicines(): Promise<
  CatalogMedicineOption[]
> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canWriteClinical.includes(user.profile.role)) {
    throw new Error('Medicine catalog access denied.')
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('medicines')
    .select(
      'id, name, generic_name, brand, category, form, strength, unit, requires_prescription'
    )
    .eq('is_active', true)
    .order('name', { ascending: true })
    .limit(500)

  if (error) {
    console.error('Active medicines catalog lookup failed:', {
      code: error.code,
    })
    throw new Error('Unable to load active pharmacy catalog medicines.')
  }

  return (data ?? []) as CatalogMedicineOption[]
}
