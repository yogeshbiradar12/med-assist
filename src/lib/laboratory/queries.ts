import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type {
  ClinicalEncounterSummary,
  LabOrderStatus,
  LabOrderSummary,
  LabResultDetail,
  LabResultStatus,
  LabTest,
} from '@/types/database'
import { PG_UUID_PATTERN } from './validations'
import { LAB_ORDER_STATUSES, LAB_RESULT_STATUSES } from './utils'

// ─── View Types ───────────────────────────────────────────────────────────────

export type LabDashboardStatsSummary = {
  totalOrders: number
  pendingOrders: number
  inProgressOrders: number
  completedOrders: number
  cancelledOrders: number
  ordersToday: number
  pendingResults: number
  finalizedResultsToday: number
  criticalResults: number
  activeTests: number
}

export type LabOrderFilters = {
  search?: string
  status?: string
  encounterId?: string
  patientId?: string
}

export type LabResultFilters = {
  labOrderId?: string
  patientId?: string
  status?: string
  onlyFinalized?: boolean
  search?: string
}

export type LabCatalogFilters = {
  activeOnly?: boolean
  search?: string
  category?: string
  status?: string // 'all' | 'active' | 'inactive'
}

// ─── Normalizers ──────────────────────────────────────────────────────────────

function normalizeOrderSummary(row: LabOrderSummary): LabOrderSummary {
  return {
    ...row,
    test_count: Number(row.test_count ?? 0),
    finalized_count: Number(row.finalized_count ?? 0),
    pending_count: Number(row.pending_count ?? 0),
    critical_count: Number(row.critical_count ?? 0),
  }
}

function normalizeResultDetail(row: LabResultDetail): LabResultDetail {
  return {
    ...row,
    turnaround_hours:
      row.turnaround_hours !== null && row.turnaround_hours !== undefined
        ? Number(row.turnaround_hours)
        : null,
  }
}

function normalizeLabTest(row: LabTest): LabTest {
  return {
    ...row,
    price: Number(row.price ?? 0),
    turnaround_hours:
      row.turnaround_hours !== null && row.turnaround_hours !== undefined
        ? Number(row.turnaround_hours)
        : null,
  }
}

// ─── Exact Role-Scoped Laboratory Dashboard Statistics (Uncapped) ─────────────

export async function getLabDashboardStats(): Promise<LabDashboardStatsSummary> {
  const user = await getCurrentUser()

  if (
    !user ||
    !['ADMIN', 'LAB_STAFF', 'DOCTOR'].includes(user.profile.role)
  ) {
    throw new Error('Laboratory statistics access denied.')
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_lab_dashboard_stats')

  if (error) {
    console.error('Lab dashboard stats failed:', { code: error.code })
    throw new Error('Unable to load laboratory statistics.')
  }

  const row = data?.[0]
  return {
    totalOrders: Number(row?.total_orders ?? 0),
    pendingOrders: Number(row?.pending_orders ?? 0),
    inProgressOrders: Number(row?.in_progress_orders ?? 0),
    completedOrders: Number(row?.completed_orders ?? 0),
    cancelledOrders: Number(row?.cancelled_orders ?? 0),
    ordersToday: Number(row?.orders_today ?? 0),
    pendingResults: Number(row?.pending_results ?? 0),
    finalizedResultsToday: Number(row?.finalized_results_today ?? 0),
    criticalResults: Number(row?.critical_results ?? 0),
    activeTests: Number(row?.active_tests ?? 0),
  }
}

// ─── Role-Scoped Laboratory Orders Directory ──────────────────────────────────

export async function getLabOrders(filters: LabOrderFilters = {}) {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewLabData.includes(user.profile.role)) {
    throw new Error('Laboratory orders access denied.')
  }

  const safeStatus =
    filters.status &&
    LAB_ORDER_STATUSES.includes(filters.status as LabOrderStatus)
      ? (filters.status as LabOrderStatus)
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
  const canLoadStats = ['ADMIN', 'LAB_STAFF', 'DOCTOR'].includes(
    user.profile.role
  )

  const [listRes, statsRes] = await Promise.all([
    supabase.rpc('get_lab_orders', {
      p_encounter_id: safeEncounterId,
      p_patient_id: safePatientId,
      p_status: safeStatus,
    }),
    canLoadStats
      ? supabase.rpc('get_lab_dashboard_stats')
      : Promise.resolve({ data: null, error: null }),
  ])

  if (listRes.error) {
    console.error('Lab orders lookup failed:', { code: listRes.error.code })
    throw new Error('Unable to load laboratory orders.')
  }

  const allOrders = (listRes.data ?? []).map(normalizeOrderSummary)

  const filtered = safeSearch
    ? allOrders.filter(
        (order) =>
          order.patient_name.toLowerCase().includes(safeSearch) ||
          order.patient_mrn.toLowerCase().includes(safeSearch) ||
          order.doctor_name.toLowerCase().includes(safeSearch) ||
          order.department_name.toLowerCase().includes(safeSearch) ||
          order.test_names.toLowerCase().includes(safeSearch) ||
          order.lab_order_id.toLowerCase().includes(safeSearch) ||
          (order.notes ?? '').toLowerCase().includes(safeSearch)
      )
    : allOrders

  const statsRow = statsRes.data?.[0]

  return {
    orders: filtered,
    stats: {
      totalOrders: Number(statsRow?.total_orders ?? allOrders.length),
      pendingOrders: Number(
        statsRow?.pending_orders ??
          allOrders.filter((o) => o.status === 'PENDING').length
      ),
      inProgressOrders: Number(
        statsRow?.in_progress_orders ??
          allOrders.filter((o) => o.status === 'IN_PROGRESS').length
      ),
      completedOrders: Number(
        statsRow?.completed_orders ??
          allOrders.filter((o) => o.status === 'COMPLETED').length
      ),
      cancelledOrders: Number(
        statsRow?.cancelled_orders ??
          allOrders.filter((o) => o.status === 'CANCELLED').length
      ),
      ordersToday: Number(statsRow?.orders_today ?? 0),
      pendingResults: Number(statsRow?.pending_results ?? 0),
      finalizedResultsToday: Number(statsRow?.finalized_results_today ?? 0),
      criticalResults: Number(statsRow?.critical_results ?? 0),
      activeTests: Number(statsRow?.active_tests ?? 0),
    } satisfies LabDashboardStatsSummary,
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      status: safeStatus ?? '',
    },
    role: user.profile.role,
  }
}

// ─── Single Laboratory Order With Results (Uncapped Detail) ───────────────────

export async function getLabOrderDetail(labOrderId: string): Promise<{
  order: LabOrderSummary
  results: LabResultDetail[]
} | null> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewLabData.includes(user.profile.role)) {
    throw new Error('Laboratory order detail access denied.')
  }

  const cleanId = labOrderId.trim()
  if (!PG_UUID_PATTERN.test(cleanId)) {
    return null
  }

  const supabase = await createClient()
  const [orderRes, resultsRes] = await Promise.all([
    supabase.rpc('get_lab_order_by_id', { p_lab_order_id: cleanId }),
    supabase.rpc('get_lab_results', {
      p_lab_order_id: cleanId,
      p_patient_id: null,
      p_status: null,
      p_only_finalized: false,
    }),
  ])

  if (orderRes.error) {
    console.error('Lab order detail failed:', { code: orderRes.error.code })
    throw new Error('Unable to load laboratory order details.')
  }

  const orderRow = orderRes.data?.[0]
  if (!orderRow) {
    return null
  }

  if (resultsRes.error) {
    console.error('Lab order results failed:', {
      code: resultsRes.error.code,
    })
    throw new Error('Unable to load laboratory test results.')
  }

  return {
    order: normalizeOrderSummary(orderRow),
    results: (resultsRes.data ?? []).map(normalizeResultDetail),
  }
}

// ─── Authorized Laboratory Results History ────────────────────────────────────

export async function getLabResults(
  filters: LabResultFilters = {}
): Promise<LabResultDetail[]> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewLabData.includes(user.profile.role)) {
    throw new Error('Laboratory results access denied.')
  }

  const safeOrderId =
    filters.labOrderId && PG_UUID_PATTERN.test(filters.labOrderId.trim())
      ? filters.labOrderId.trim()
      : null
  const safePatientId =
    filters.patientId && PG_UUID_PATTERN.test(filters.patientId.trim())
      ? filters.patientId.trim()
      : null
  const safeStatus =
    filters.status &&
    LAB_RESULT_STATUSES.includes(filters.status as LabResultStatus)
      ? (filters.status as LabResultStatus)
      : null
  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_lab_results', {
    p_lab_order_id: safeOrderId,
    p_patient_id: safePatientId,
    p_status: safeStatus,
    p_only_finalized: Boolean(filters.onlyFinalized),
  })

  if (error) {
    console.error('Lab results lookup failed:', { code: error.code })
    throw new Error('Unable to load laboratory results.')
  }

  const normalized = (data ?? []).map(normalizeResultDetail)

  if (!safeSearch) return normalized

  return normalized.filter(
    (r) =>
      r.patient_name.toLowerCase().includes(safeSearch) ||
      r.patient_mrn.toLowerCase().includes(safeSearch) ||
      r.test_name.toLowerCase().includes(safeSearch) ||
      r.test_code.toLowerCase().includes(safeSearch) ||
      r.doctor_name.toLowerCase().includes(safeSearch) ||
      (r.value ?? '').toLowerCase().includes(safeSearch) ||
      (r.interpreted_by_name ?? '').toLowerCase().includes(safeSearch)
  )
}

// ─── Encounter-Linked Laboratory Orders & Finalized Results ───────────────────

export async function getEncounterLabOrders(encounterId: string): Promise<{
  orders: LabOrderSummary[]
  resultsByOrderId: Record<string, LabResultDetail[]>
}> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewLabData.includes(user.profile.role)) {
    return { orders: [], resultsByOrderId: {} }
  }

  const cleanId = encounterId.trim()
  if (!PG_UUID_PATTERN.test(cleanId)) {
    return { orders: [], resultsByOrderId: {} }
  }

  const supabase = await createClient()
  const { data: orderRows, error } = await supabase.rpc('get_lab_orders', {
    p_encounter_id: cleanId,
    p_patient_id: null,
    p_status: null,
  })

  if (error || !orderRows || orderRows.length === 0) {
    return { orders: [], resultsByOrderId: {} }
  }

  const orders = orderRows.map(normalizeOrderSummary)
  const resultResponses = await Promise.all(
    orders.map((order) =>
      supabase.rpc('get_lab_results', {
        p_lab_order_id: order.lab_order_id,
        p_patient_id: null,
        p_status: null,
        p_only_finalized: false,
      })
    )
  )

  const resultsByOrderId: Record<string, LabResultDetail[]> = {}
  orders.forEach((order, idx) => {
    const res = resultResponses[idx]
    resultsByOrderId[order.lab_order_id] = (res.data ?? []).map(
      normalizeResultDetail
    )
  })

  return { orders, resultsByOrderId }
}

// ─── Eligible Open Encounters for Doctor Lab Ordering ─────────────────────────

export async function getEligibleLabEncounters(): Promise<
  ClinicalEncounterSummary[]
> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canOrderLabTests.includes(user.profile.role)) {
    return []
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_encounters')

  if (error) {
    console.error('Eligible lab encounters failed:', { code: error.code })
    throw new Error('Unable to load eligible clinical encounters.')
  }

  return (data ?? []).filter(
    (enc) =>
      enc.doctor_id === user.id &&
      enc.status === 'OPEN' &&
      (!enc.admission_id || enc.admission_status === 'ADMITTED')
  )
}

// ─── Laboratory Test Catalog Directory ────────────────────────────────────────

export async function getLabTestCatalog(filters: LabCatalogFilters = {}) {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.isStaff.includes(user.profile.role)) {
    throw new Error('Laboratory test catalog access denied.')
  }

  const supabase = await createClient()
  let query = supabase
    .from('lab_tests')
    .select(
      'id, name, code, category, description, unit, normal_range, turnaround_hours, price, is_active, created_at, updated_at'
    )
    .order('category', { ascending: true })
    .order('name', { ascending: true })
    .limit(500)

  if (filters.activeOnly) {
    query = query.eq('is_active', true)
  }

  const { data, error } = await query

  if (error) {
    console.error('Lab test catalog lookup failed:', { code: error.code })
    throw new Error('Unable to load laboratory test catalog.')
  }

  const allTests = ((data ?? []) as LabTest[]).map(normalizeLabTest)

  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()
  const safeCategory = (filters.category ?? '').trim().toUpperCase()
  const safeStatus =
    filters.status === 'active' || filters.status === 'inactive'
      ? filters.status
      : 'all'

  const filtered = allTests.filter((test) => {
    if (safeCategory && test.category.toUpperCase() !== safeCategory) {
      return false
    }
    if (safeStatus === 'active' && !test.is_active) return false
    if (safeStatus === 'inactive' && test.is_active) return false

    if (safeSearch) {
      const matches =
        test.name.toLowerCase().includes(safeSearch) ||
        test.code.toLowerCase().includes(safeSearch) ||
        test.category.toLowerCase().includes(safeSearch) ||
        (test.description ?? '').toLowerCase().includes(safeSearch)
      if (!matches) return false
    }
    return true
  })

  const categories = Array.from(
    new Set(allTests.map((t) => t.category.toUpperCase()))
  ).sort((a, b) => a.localeCompare(b))

  return {
    tests: filtered,
    allTests,
    categories,
    activeCount: allTests.filter((t) => t.is_active).length,
    inactiveCount: allTests.filter((t) => !t.is_active).length,
    canManageCatalog: PERMISSIONS.canManageLabCatalog.includes(
      user.profile.role
    ),
  }
}
