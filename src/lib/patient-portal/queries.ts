import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { getPatientPortalAppointments } from '@/lib/appointments/queries'
import { getPatientPortalAdmissions } from '@/lib/admissions/queries'
import { ENCOUNTER_TYPES } from '@/lib/encounters/utils'
import { PRESCRIPTION_STATUSES } from '@/lib/prescriptions/utils'
import type {
  AppointmentSummary,
  AdmissionSummary,
  ClinicalEncounterSummary,
  EncounterType,
  LabOrderSummary,
  LabResultDetail,
  PatientAccountLinkInfo,
  PatientPortalSummary,
  PrescriptionItemDetail,
  PrescriptionStatus,
  PrescriptionSummary,
} from '@/types/database'
import { PG_UUID_PATTERN } from './validations'
import type { PatientActivityItem } from './utils'

// ─── Normalizers ──────────────────────────────────────────────────────────────

function normalizePortalSummary(row: PatientPortalSummary): PatientPortalSummary {
  return {
    ...row,
    upcoming_appointments_count: Number(row.upcoming_appointments_count ?? 0),
    total_appointments_count: Number(row.total_appointments_count ?? 0),
    active_admissions_count: Number(row.active_admissions_count ?? 0),
    total_admissions_count: Number(row.total_admissions_count ?? 0),
    completed_encounters_count: Number(row.completed_encounters_count ?? 0),
    prescriptions_count: Number(row.prescriptions_count ?? 0),
    finalized_lab_reports_count: Number(row.finalized_lab_reports_count ?? 0),
    unread_notifications_count: Number(row.unread_notifications_count ?? 0),
  }
}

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

function normalizeLabOrder(row: LabOrderSummary): LabOrderSummary {
  return {
    ...row,
    test_count: Number(row.test_count ?? 0),
    finalized_count: Number(row.finalized_count ?? 0),
    pending_count: Number(row.pending_count ?? 0),
    critical_count: Number(row.critical_count ?? 0),
  }
}

function normalizeLabResult(row: LabResultDetail): LabResultDetail {
  return {
    ...row,
    turnaround_hours:
      row.turnaround_hours !== null && row.turnaround_hours !== undefined
        ? Number(row.turnaround_hours)
        : null,
  }
}

// ─── Internal: Verify Portal User & Load Own Linked Patient Summary ───────────

async function requirePatientPortalUser() {
  const user = await getCurrentUser()
  if (
    !user ||
    (user.profile.role !== 'PATIENT' && user.profile.role !== 'ADMIN')
  ) {
    throw new Error('Patient portal access denied.')
  }
  return user
}

export async function getPatientPortalSummary(): Promise<PatientPortalSummary | null> {
  await requirePatientPortalUser()
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('get_patient_portal_summary')

  if (error) {
    console.error('Patient portal summary lookup failed:', {
      code: error.code,
    })
    throw new Error('Unable to load your medical profile summary.')
  }

  const row = data?.[0]
  return row ? normalizePortalSummary(row) : null
}

// ─── 1. Patient Dashboard Overview ────────────────────────────────────────────

export type PatientPortalOverviewData = {
  summary: PatientPortalSummary | null
  upcomingAppointments: AppointmentSummary[]
  activeAdmission: AdmissionSummary | null
  recentConsultations: ClinicalEncounterSummary[]
  recentPrescriptions: PrescriptionSummary[]
  recentLabReports: LabOrderSummary[]
  recentActivity: PatientActivityItem[]
  serverNowIso: string
}

export async function getPatientPortalOverview(): Promise<PatientPortalOverviewData> {
  const serverNowIso = new Date().toISOString()
  const summary = await getPatientPortalSummary()

  if (!summary) {
    return {
      summary: null,
      upcomingAppointments: [],
      activeAdmission: null,
      recentConsultations: [],
      recentPrescriptions: [],
      recentLabReports: [],
      recentActivity: [],
      serverNowIso,
    }
  }

  const supabase = await createClient()
  const ownPatientId = summary.patient_id

  const [
    appointmentsData,
    admissionsData,
    encountersRes,
    prescriptionsRes,
    labOrdersRes,
  ] = await Promise.all([
    getPatientPortalAppointments(),
    getPatientPortalAdmissions(),
    supabase.rpc('get_encounters'),
    supabase.rpc('get_prescriptions', {
      p_encounter_id: null,
      p_patient_id: ownPatientId,
      p_status: null,
    }),
    supabase.rpc('get_lab_orders', {
      p_encounter_id: null,
      p_patient_id: ownPatientId,
      p_status: 'COMPLETED',
    }),
  ])

  const ownCompletedConsultations = (encountersRes.data ?? []).filter(
    (enc) => enc.patient_id === ownPatientId && enc.status === 'COMPLETED'
  )

  const ownPrescriptions = (prescriptionsRes.data ?? [])
    .filter(
      (rx) =>
        rx.patient_id === ownPatientId && rx.encounter_status === 'COMPLETED'
    )
    .map(normalizePrescriptionSummary)

  const ownLabReports = (labOrdersRes.data ?? [])
    .filter(
      (order) =>
        order.patient_id === ownPatientId &&
        order.status === 'COMPLETED' &&
        order.encounter_status === 'COMPLETED'
    )
    .map(normalizeLabOrder)

  // Build unified Recent Authorized Medical Activity timeline
  const activity: PatientActivityItem[] = []

  for (const appt of appointmentsData.upcoming.slice(0, 3)) {
    activity.push({
      id: `appt-${appt.appointment_id}`,
      kind: 'APPOINTMENT',
      title: `Appointment with Dr. ${appt.doctor_name}`,
      subtitle: appt.department_name,
      statusLabel: appt.status,
      timestamp: appt.scheduled_at,
      href: '/dashboard/patient/appointments',
    })
  }

  if (admissionsData.activeAdmission) {
    const adm = admissionsData.activeAdmission
    activity.push({
      id: `adm-${adm.admission_id}`,
      kind: 'ADMISSION',
      title: `Inpatient Admission · ${adm.ward_name} (Bed ${adm.bed_number})`,
      subtitle: `Attending: Dr. ${adm.doctor_name}`,
      statusLabel: adm.status,
      timestamp: adm.admitted_at,
      href: '/dashboard/patient/admissions',
    })
  }

  for (const enc of ownCompletedConsultations.slice(0, 4)) {
    activity.push({
      id: `enc-${enc.encounter_id}`,
      kind: 'CONSULTATION',
      title: `${enc.encounter_type} Consultation with Dr. ${enc.doctor_name}`,
      subtitle: enc.diagnosis?.trim() || enc.department_name,
      statusLabel: enc.status,
      timestamp: enc.ended_at ?? enc.started_at,
      href: `/dashboard/patient/medical-records/${enc.encounter_id}`,
    })
  }

  for (const rx of ownPrescriptions.slice(0, 4)) {
    activity.push({
      id: `rx-${rx.prescription_id}`,
      kind: 'PRESCRIPTION',
      title: `Prescription from Dr. ${rx.doctor_name}`,
      subtitle: `${rx.item_count} ${rx.item_count === 1 ? 'medicine' : 'medicines'} · ${rx.department_name}`,
      statusLabel: rx.status,
      timestamp: rx.created_at,
      href: `/dashboard/patient/prescriptions/${rx.prescription_id}`,
    })
  }

  for (const lab of ownLabReports.slice(0, 4)) {
    activity.push({
      id: `lab-${lab.lab_order_id}`,
      kind: 'LAB_REPORT',
      title: `Lab Report: ${lab.test_names || 'Diagnostic Panel'}`,
      subtitle: `Ordered by Dr. ${lab.doctor_name}`,
      statusLabel: 'FINALIZED',
      timestamp: lab.updated_at || lab.ordered_at,
      href: `/dashboard/patient/lab-reports/${lab.lab_order_id}`,
    })
  }

  activity.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))

  return {
    summary,
    upcomingAppointments: appointmentsData.upcoming.slice(0, 3),
    activeAdmission: admissionsData.activeAdmission,
    recentConsultations: ownCompletedConsultations.slice(0, 4),
    recentPrescriptions: ownPrescriptions.slice(0, 4),
    recentLabReports: ownLabReports.slice(0, 4),
    recentActivity: activity.slice(0, 8),
    serverNowIso,
  }
}

// ─── 2. Patient Completed Consultations / Medical Records ─────────────────────

export type PatientMedicalRecordFilters = {
  search?: string
  type?: string
}

export async function getPatientMedicalRecords(
  filters: PatientMedicalRecordFilters = {}
) {
  const summary = await getPatientPortalSummary()

  const safeType =
    filters.type && ENCOUNTER_TYPES.includes(filters.type as EncounterType)
      ? (filters.type as EncounterType)
      : ''
  const rawSearch = (filters.search ?? '').trim().slice(0, 100)
  const safeSearch = rawSearch.toLowerCase()

  if (!summary) {
    return {
      linkedPatient: null,
      records: [] as ClinicalEncounterSummary[],
      totalCount: 0,
      filters: { search: rawSearch, type: safeType },
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_encounters')

  if (error) {
    console.error('Patient medical records lookup failed:', {
      code: error.code,
    })
    throw new Error('Unable to load your consultation records.')
  }

  const ownCompleted = (data ?? []).filter(
    (enc) =>
      enc.patient_id === summary.patient_id && enc.status === 'COMPLETED'
  )

  const filtered = ownCompleted.filter((enc) => {
    if (safeType && enc.encounter_type !== safeType) return false
    if (safeSearch) {
      const matches =
        enc.doctor_name.toLowerCase().includes(safeSearch) ||
        enc.department_name.toLowerCase().includes(safeSearch) ||
        (enc.chief_complaint ?? '').toLowerCase().includes(safeSearch) ||
        (enc.diagnosis ?? '').toLowerCase().includes(safeSearch) ||
        (enc.treatment_plan ?? '').toLowerCase().includes(safeSearch) ||
        (enc.ward_name ?? '').toLowerCase().includes(safeSearch)
      if (!matches) return false
    }
    return true
  })

  return {
    linkedPatient: summary,
    records: filtered,
    totalCount: summary.completed_encounters_count,
    filters: { search: rawSearch, type: safeType },
  }
}

// ─── 3. Patient Single Consultation Detail (+ Prescriptions & Lab Reports) ────

export async function getPatientMedicalRecordDetail(encounterId: string) {
  const summary = await getPatientPortalSummary()
  if (!summary) {
    return { linkedPatient: null, detail: null }
  }

  const cleanId = encounterId.trim()
  if (!PG_UUID_PATTERN.test(cleanId)) {
    return { linkedPatient: summary, detail: null }
  }

  const supabase = await createClient()
  const [encRes, rxRes, labRes] = await Promise.all([
    supabase.rpc('get_encounter_by_id', { p_encounter_id: cleanId }),
    supabase.rpc('get_prescriptions', {
      p_encounter_id: cleanId,
      p_patient_id: summary.patient_id,
      p_status: null,
    }),
    supabase.rpc('get_lab_orders', {
      p_encounter_id: cleanId,
      p_patient_id: summary.patient_id,
      p_status: 'COMPLETED',
    }),
  ])

  if (encRes.error) {
    console.error('Patient encounter detail lookup failed:', {
      code: encRes.error.code,
    })
    throw new Error('Unable to load consultation details.')
  }

  const encounter = encRes.data?.[0]

  // Strictly enforce ownership and COMPLETED lifecycle
  if (
    !encounter ||
    encounter.patient_id !== summary.patient_id ||
    encounter.status !== 'COMPLETED'
  ) {
    return { linkedPatient: summary, detail: null }
  }

  const prescriptions = (rxRes.data ?? [])
    .filter(
      (rx) =>
        rx.patient_id === summary.patient_id &&
        rx.encounter_id === encounter.encounter_id &&
        rx.encounter_status === 'COMPLETED'
    )
    .map(normalizePrescriptionSummary)

  const labReports = (labRes.data ?? [])
    .filter(
      (order) =>
        order.patient_id === summary.patient_id &&
        order.encounter_id === encounter.encounter_id &&
        order.status === 'COMPLETED' &&
        order.encounter_status === 'COMPLETED'
    )
    .map(normalizeLabOrder)

  return {
    linkedPatient: summary,
    detail: {
      encounter,
      prescriptions,
      labReports,
    },
  }
}

// ─── 4. Patient Prescriptions Directory & Detail ──────────────────────────────

export type PatientPrescriptionFilters = {
  search?: string
  status?: string
}

export async function getPatientPrescriptions(
  filters: PatientPrescriptionFilters = {}
) {
  const summary = await getPatientPortalSummary()
  const safeStatus =
    filters.status &&
    PRESCRIPTION_STATUSES.includes(filters.status as PrescriptionStatus)
      ? (filters.status as PrescriptionStatus)
      : null
  const rawSearch = (filters.search ?? '').trim().slice(0, 100)
  const safeSearch = rawSearch.toLowerCase()

  if (!summary) {
    return {
      linkedPatient: null,
      prescriptions: [] as PrescriptionSummary[],
      totalCount: 0,
      filters: { search: rawSearch, status: safeStatus ?? '' },
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_prescriptions', {
    p_encounter_id: null,
    p_patient_id: summary.patient_id,
    p_status: safeStatus,
  })

  if (error) {
    console.error('Patient prescriptions lookup failed:', { code: error.code })
    throw new Error('Unable to load your prescriptions.')
  }

  const ownPrescriptions = (data ?? [])
    .filter(
      (rx) =>
        rx.patient_id === summary.patient_id &&
        rx.encounter_status === 'COMPLETED'
    )
    .map(normalizePrescriptionSummary)

  const filtered = safeSearch
    ? ownPrescriptions.filter(
        (rx) =>
          rx.doctor_name.toLowerCase().includes(safeSearch) ||
          rx.department_name.toLowerCase().includes(safeSearch) ||
          rx.prescription_id.toLowerCase().includes(safeSearch) ||
          (rx.notes ?? '').toLowerCase().includes(safeSearch)
      )
    : ownPrescriptions

  return {
    linkedPatient: summary,
    prescriptions: filtered,
    totalCount: summary.prescriptions_count,
    filters: { search: rawSearch, status: safeStatus ?? '' },
  }
}

export async function getPatientPrescriptionDetail(prescriptionId: string) {
  const summary = await getPatientPortalSummary()
  if (!summary) {
    return { linkedPatient: null, detail: null }
  }

  const cleanId = prescriptionId.trim()
  if (!PG_UUID_PATTERN.test(cleanId)) {
    return { linkedPatient: summary, detail: null }
  }

  const supabase = await createClient()
  const [rxRes, itemsRes] = await Promise.all([
    supabase.rpc('get_prescription_by_id', { p_prescription_id: cleanId }),
    supabase.rpc('get_prescription_items', { p_prescription_id: cleanId }),
  ])

  if (rxRes.error) {
    console.error('Patient prescription detail lookup failed:', {
      code: rxRes.error.code,
    })
    throw new Error('Unable to load prescription details.')
  }

  const rxRow = rxRes.data?.[0]

  // Strictly enforce ownership and COMPLETED consultation lifecycle
  if (
    !rxRow ||
    rxRow.patient_id !== summary.patient_id ||
    rxRow.encounter_status !== 'COMPLETED'
  ) {
    return { linkedPatient: summary, detail: null }
  }

  if (itemsRes.error) {
    console.error('Patient prescription items lookup failed:', {
      code: itemsRes.error.code,
    })
    throw new Error('Unable to load prescribed medicines.')
  }

  return {
    linkedPatient: summary,
    detail: {
      prescription: normalizePrescriptionSummary(rxRow),
      items: (itemsRes.data ?? []).map(normalizePrescriptionItem),
    },
  }
}

// ─── 5. Patient Finalized Laboratory Reports Directory & Detail ───────────────

export type PatientLabReportFilters = {
  search?: string
}

export async function getPatientLabReports(
  filters: PatientLabReportFilters = {}
) {
  const summary = await getPatientPortalSummary()
  const rawSearch = (filters.search ?? '').trim().slice(0, 100)
  const safeSearch = rawSearch.toLowerCase()

  if (!summary) {
    return {
      linkedPatient: null,
      reports: [] as LabOrderSummary[],
      totalCount: 0,
      filters: { search: rawSearch },
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_lab_orders', {
    p_encounter_id: null,
    p_patient_id: summary.patient_id,
    p_status: 'COMPLETED',
  })

  if (error) {
    console.error('Patient lab reports lookup failed:', { code: error.code })
    throw new Error('Unable to load your laboratory reports.')
  }

  // Strictly enforce ownership, COMPLETED order, and COMPLETED encounter
  const finalizedReports = (data ?? [])
    .filter(
      (order) =>
        order.patient_id === summary.patient_id &&
        order.status === 'COMPLETED' &&
        order.encounter_status === 'COMPLETED'
    )
    .map(normalizeLabOrder)

  const filtered = safeSearch
    ? finalizedReports.filter(
        (order) =>
          order.test_names.toLowerCase().includes(safeSearch) ||
          order.doctor_name.toLowerCase().includes(safeSearch) ||
          order.department_name.toLowerCase().includes(safeSearch) ||
          order.lab_order_id.toLowerCase().includes(safeSearch) ||
          (order.notes ?? '').toLowerCase().includes(safeSearch)
      )
    : finalizedReports

  return {
    linkedPatient: summary,
    reports: filtered,
    totalCount: summary.finalized_lab_reports_count,
    filters: { search: rawSearch },
  }
}

export async function getPatientLabReportDetail(labOrderId: string) {
  const summary = await getPatientPortalSummary()
  if (!summary) {
    return { linkedPatient: null, detail: null }
  }

  const cleanId = labOrderId.trim()
  if (!PG_UUID_PATTERN.test(cleanId)) {
    return { linkedPatient: summary, detail: null }
  }

  const supabase = await createClient()
  const [orderRes, resultsRes] = await Promise.all([
    supabase.rpc('get_lab_order_by_id', { p_lab_order_id: cleanId }),
    supabase.rpc('get_lab_results', {
      p_lab_order_id: cleanId,
      p_patient_id: summary.patient_id,
      p_status: null,
      p_only_finalized: true,
    }),
  ])

  if (orderRes.error) {
    console.error('Patient lab report detail failed:', {
      code: orderRes.error.code,
    })
    throw new Error('Unable to load laboratory report details.')
  }

  const orderRow = orderRes.data?.[0]

  // Strictly enforce ownership, finalized COMPLETED order, and COMPLETED encounter
  if (
    !orderRow ||
    orderRow.patient_id !== summary.patient_id ||
    orderRow.status !== 'COMPLETED' ||
    orderRow.encounter_status !== 'COMPLETED'
  ) {
    return { linkedPatient: summary, detail: null }
  }

  if (resultsRes.error) {
    console.error('Patient lab report results failed:', {
      code: resultsRes.error.code,
    })
    throw new Error('Unable to load laboratory results.')
  }

  // Only expose finalized results (never pending/draft rows)
  const finalizedResults = (resultsRes.data ?? [])
    .filter(
      (r) =>
        r.patient_id === summary.patient_id &&
        r.lab_order_id === orderRow.lab_order_id &&
        Boolean(r.resulted_at)
    )
    .map(normalizeLabResult)

  if (finalizedResults.length === 0) {
    return { linkedPatient: summary, detail: null }
  }

  return {
    linkedPatient: summary,
    detail: {
      order: normalizeLabOrder(orderRow),
      results: finalizedResults,
    },
  }
}

// ─── 6. Staff-Only: Patient Account Link Info ─────────────────────────────────

export async function getPatientAccountLinkInfo(
  patientId: string
): Promise<PatientAccountLinkInfo | null> {
  const user = await getCurrentUser()

  if (
    !user ||
    !PERMISSIONS.canLinkPatientAccounts.includes(user.profile.role)
  ) {
    throw new Error('Patient account link access denied.')
  }

  const cleanId = patientId.trim()
  if (!PG_UUID_PATTERN.test(cleanId)) {
    return null
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_patient_account_link_info', {
    p_patient_id: cleanId,
  })

  if (error) {
    console.error('Patient account link info lookup failed:', {
      code: error.code,
    })
    return null
  }

  return data?.[0] ?? null
}
